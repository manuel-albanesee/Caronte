'use strict';
// Baseline formale degli strumenti: R4, R5, R6a, R6b, R7a, R7b, R7c e coerenza registro/test (D8).
// Ogni proprieta' descrive il comportamento CORRETTO; le precondizioni d'impianto usano assert.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  check, findings, knownDefect, SRC, tempDir, gitRepo, put, interleaveRead, trySymlink, cleanEnv,
} = require('./helpers/formal-lab.cjs');

const NOW = Date.parse('2026-12-26T12:00:00Z');

// Esegue un piano ptc_run nella sessione e ritorna il risultato MCP
function ptcCaller(dispatch, session) {
  let id = 0;
  return async (plan) => {
    const reply = await dispatch({
      id: ++id, method: 'tools/call', params: { name: 'ptc_run', arguments: { plan: JSON.stringify(plan) } },
    }, session);
    return reply.result;
  };
}

test('R4: un handle PTC non resta leggibile dopo che l\'input diventa un link fuori root', async (t) => {
  const { dispatch, createSession } = require(path.join(SRC, 'tools', 'ptc-local', 'ptc-mcp-server.cjs'));
  const root = gitRepo(t, { 'p.txt': 'x\n' });
  const outside = put(tempDir(t), 'out.txt', 'x\n');
  // Il link si prova prima di knownDefect: un salto non va scambiato per «risulta corretto»
  if (!trySymlink(t, outside, path.join(tempDir(t), 'probe-link'))) return;

  const cwd = process.cwd();
  process.chdir(root);
  const session = createSession({ root, enabled: true, cache: true });
  const call = ptcCaller(dispatch, session);
  try {
    await knownDefect('R4', async () => {
      const query = { recipe: 'file_stats', glob: 'p.txt' };
      const stored = await call({ ...query, store: true });
      assert.ok(!stored.isError, 'impianto: store riuscito');
      const handle = JSON.parse(stored.content[0].text).handle;
      assert.equal(typeof handle, 'string');
      const before = await call({ handle, op: 'get' });
      assert.ok(!before.isError, 'impianto: handle leggibile prima del link');

      fs.unlinkSync(path.join(root, 'p.txt'));
      fs.symlinkSync(outside, path.join(root, 'p.txt'));
      const fresh = await call(query);
      assert.deepEqual(JSON.parse(fresh.content[0].text).data, [], 'impianto: la lettura nuova del link esterno non vede il file');

      const stale = await call({ handle, op: 'get' });
      check('R4', stale.isError === true, 'handle ancora leggibile dopo il link fuori root');
    });
  } finally {
    process.chdir(cwd);
    session.store.clear();
    session.cache.clear();
  }
});

test('R5: cambiare policy.json invalida la ricevuta ICM', async (t) => {
  const icm = require(path.join(SRC, '.claude', 'routing', 'icm.cjs'));
  await knownDefect('R5', async () => {
    const root = tempDir(t);
    put(root, '.icm/j/c.md', 'contratto');
    put(root, '.icm/j/i.md', 'input');
    put(root, '.icm/j/o.md', 'output');
    put(root, '.claude/routing/policy.json', '{}');
    const manifest = '.icm/j/run.json';
    put(root, manifest, {
      version: 1, runId: 'r5',
      stages: [{
        id: 'one', contract: '.icm/j/c.md', dependsOn: [], inputs: ['.icm/j/i.md'], outputs: ['.icm/j/o.md'],
        verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] },
      }],
    });
    const run = icm.loadRun(root, manifest);
    assert.equal(icm.check(run, 'one').status, 'pass');
    assert.equal(icm.valid(run, 'one').ok, true, 'impianto: ricevuta valida prima della modifica');

    put(root, '.claude/routing/policy.json', '{"mode":"strict"}');
    check('R5', icm.valid(run, 'one').ok === false, 'ricevuta ancora valida dopo la modifica di policy.json');
  });
});

// Root con policy reale (maxReads indicato) e turno aperto per la sessione 'b'
function budgetRoot(t, maxReads) {
  const pol = require(path.join(SRC, '.claude', 'routing', 'policy.cjs'));
  const root = gitRepo(t);
  const data = JSON.parse(fs.readFileSync(path.join(SRC, '.claude', 'routing', 'policy.json'), 'utf8'));
  data.coordinator.strict = { ...data.coordinator.strict, maxReads };
  put(root, '.claude/routing/policy.json', data);
  const env = cleanEnv({ CLAUDE_PROJECT_DIR: root, CARONTE_DELEGATION: 'strict' });
  pol.newTurn(pol.load(root, env), root, { session_id: 'b', prompt: 'x' });
  const hook = require(path.join(SRC, '.claude', 'hooks', 'coordinator-budget.cjs'));
  const call = (tool, input) => {
    const out = hook.run({
      session_id: 'b', cwd: root, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input,
    }, env);
    return out?.hookSpecificOutput?.permissionDecision || 'ok';
  };
  return { pol, root, env, call };
}

test('R6a: due chiamate CLI PTC con lo stesso istante sono contate entrambe', async (t) => {
  await knownDefect('R6a', async () => {
    const { pol, root, call } = budgetRoot(t, 100);
    const cli = { command: 'node tools/ptc-local/ptc-local.cjs -' };
    const reads = () => pol.readState(root, 'b').state.reads;
    const holder = pol.readState(root, 'b');
    assert.equal(holder.state.reads, 0, 'impianto: turno appena aperto');
    const at = Date.now() - 1000;
    holder.state.ptcSeenAt = at - 10;
    fs.writeFileSync(holder.file, JSON.stringify(holder.state));
    const log = path.join(root, '.git', 'claude-routing-work', 'ptc-local', 'calls.jsonl');
    const record = JSON.stringify({ at, calls: 1 }) + '\n';

    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, record);
    call('Bash', cli);
    const first = reads();
    assert.equal(first, 1, 'impianto: la prima chiamata e\' contata');

    fs.appendFileSync(log, record);
    call('Bash', cli);
    check('R6a', reads() === first + 1, 'la seconda chiamata con lo stesso at non e\' contata');
  });
});

test('R6b: con policy.json corrotta la Read del coordinatore e\' negata', async (t) => {
  await knownDefect('R6b', async () => {
    const { root, call } = budgetRoot(t, 100);
    assert.equal(call('Read', { file_path: 'a.txt' }), 'ok', 'impianto: Read ammessa con policy valida');
    put(root, '.claude/routing/policy.json', 'x');
    check('R6b', call('Read', { file_path: 'a.txt' }) === 'deny', 'Read ammessa con policy corrotta (fail-open)');
  });
});

// Fixture autopilota: repo Git con un manifest a una fase e transcript fuori dalla root
function autopilot(t) {
  const ap = require(path.join(SRC, '.claude', 'routing', 'autopilot.cjs'));
  const manifest = '.icm/job/run.json';
  const root = gitRepo(t, {
    '.icm/job/contract.md': 'approve a documentation task',
    '.icm/job/input.md': 'input',
    '.claude/routing/policy.json': '{}',
    [manifest]: {
      version: 1, runId: 'probe',
      stages: [{
        id: 'one', contract: '.icm/job/contract.md', dependsOn: [], inputs: ['.icm/job/input.md'],
        outputs: ['.icm/job/output.md'], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] },
      }],
    },
  });
  const transcriptPath = path.join(tempDir(t), 'transcript.jsonl');
  const session = 'probe-session';
  const event = { session_id: session, transcript_path: transcriptPath, cwd: root };
  const prompt = 'autopilota approva ' + manifest + ' ' + ap.fingerprint(root, manifest).short;
  const human = { type: 'user', origin: { kind: 'human' }, message: { content: prompt } };
  let uuidSeq = 0;
  const assistant = () => ({ type: 'assistant', uuid: 'a' + (++uuidSeq), message: { usage: { input_tokens: 10, output_tokens: 5 }, content: [] } });
  const transcript = (...rows) => fs.writeFileSync(transcriptPath, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const read = () => ap.readState(root, session);
  const stop = (now) => ap.onStop(root, event, now);
  const activate = () => {
    transcript(human, assistant());
    ap.onPrompt(root, { ...event, prompt }, NOW);
    const out = stop(NOW + 1);
    assert.equal(out?.decision, 'block', 'impianto: attivazione con continuazione');
    assert.equal(read().status, 'on');
  };
  return { ap, root, manifest, session, transcriptPath, transcript, human, assistant, read, stop, activate };
}

test('R7a: cambiare policy.json cambia l\'impronta e ferma la continuazione', async (t) => {
  await knownDefect('R7a', async () => {
    const f = autopilot(t);
    f.activate();
    const before = f.ap.fingerprint(f.root, f.manifest).fingerprint;
    assert.equal(f.read().fingerprint, before, 'impianto: impronta registrata uguale a quella corrente');

    put(f.root, '.claude/routing/policy.json', '{"mode":"strict"}');
    const after = f.ap.fingerprint(f.root, f.manifest).fingerprint;
    check('R7a', after !== before, 'impronta invariata dopo la modifica di policy.json');
    f.transcript(f.human, f.assistant(), f.assistant());
    check('R7a', f.stop(NOW + 2)?.decision !== 'block', 'continuazione prosegue con policy cambiata');
  });
});

test('R7b: un stop da CLI durante onStop non va perso', async (t) => {
  await knownDefect('R7b', async () => {
    const f = autopilot(t);
    f.activate();
    f.transcript(f.human, f.assistant(), f.assistant());
    const transcript = path.resolve(f.transcriptPath);
    const stopFromCli = () => f.ap.main(['stop', f.session], cleanEnv({ CLAUDE_PROJECT_DIR: f.root }), () => {});
    interleaveRead((file) => path.resolve(file) === transcript, stopFromCli, () => f.stop(NOW + 2));
    check('R7b', f.read().status !== 'on', 'lo stop da CLI e\' stato sovrascritto: stato di nuovo on');
  });
});

test('R7c: un file non tracciato rende l\'impronta non pulita', async (t) => {
  await knownDefect('R7c', async () => {
    const f = autopilot(t);
    assert.equal(f.ap.fingerprint(f.root, f.manifest).clean, true, 'impianto: repo pulito');
    put(f.root, 'untracked.txt', 'fixture');
    check('R7c', f.ap.fingerprint(f.root, f.manifest).clean === false, 'clean resta true con un file non tracciato');
  });
});

test('D8: gli id del registro coincidono con quelli dei file formal-baseline', () => {
  const dir = path.join(SRC, 'tests');
  const files = fs.readdirSync(dir).filter((name) => /^formal-baseline-.*\.test\.cjs$/.test(name));
  assert.ok(files.length >= 2, 'impianto: attesi almeno i file routing e tools');
  const ids = [];
  for (const name of files) {
    for (const m of fs.readFileSync(path.join(dir, name), 'utf8').matchAll(/knownDefect\('([^']+)'/g)) ids.push(m[1]);
  }
  assert.equal(new Set(ids).size, ids.length, 'id ripetuto nei file');
  assert.deepEqual([...ids].sort(), findings().map((f) => f.id).sort());
});
