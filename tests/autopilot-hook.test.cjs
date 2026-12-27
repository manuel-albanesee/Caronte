const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const stop = require('../.claude/hooks/coordinator-stop.cjs');
const policyRules = require('../.claude/routing/policy.cjs');
const A = require('../.claude/routing/autopilot.cjs');
const icm = require('../.claude/routing/icm.cjs');

const kit = path.resolve(__dirname, '..');
const M = '.icm/demo/run.json';
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();

function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function git(root, ...args) { assert.equal(spawnSync('git', args, { cwd: root }).status, 0, `git ${args.join(' ')}`); }

function stageDef(id, dependsOn) {
  return { id, contract: `.icm/demo/${id}/CONTEXT.md`, inputs: [], outputs: [`docs/${id}.md`], dependsOn, verify: { command: 'node', args: ['-e', 'process.exit(0)'] } };
}

function repo(t, withPolicy = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-aphook-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q');
  const stages = [stageDef('01_doc', []), stageDef('02_doc', ['01_doc'])];
  if (withPolicy) write(root, '.claude/routing/policy.json', fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  write(root, M, JSON.stringify({ version: 1, runId: 'demo-1', objective: 'demo', stages }, null, 2));
  for (const s of stages) { write(root, s.contract, `contratto ${s.id}`); write(root, s.outputs[0], 'x'); }
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base');
  return root;
}

function trans(t, records) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-aphook-tr-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transcript.jsonl');
  fs.writeFileSync(file, records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n');
  return file;
}

const human = (content) => ({ type: 'user', message: { role: 'user', content } });
let uuidSeq = 0;
const asst = () => ({ type: 'assistant', uuid: 'u' + (++uuidSeq), message: { role: 'assistant', content: [] } });
const many = (k) => Array.from({ length: k }, asst);
const envOf = (root) => ({ CLAUDE_PROJECT_DIR: root });
const ev = (root, name, extra = {}) => ({ hook_event_name: name, session_id: 's1', cwd: root, ...extra });
const prompt = (root, text, file) => ev(root, 'UserPromptSubmit', { prompt: text, transcript_path: file });
const stopEv = (root, file, extra = {}) => ev(root, 'Stop', { transcript_path: file, ...extra });
const ctx = (message) => ({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: message } });
const stateOf = (root) => A.readState(root, 's1');
const approveText = (root) => `autopilota approva ${M} ${A.fingerprint(root, M).short}`;
const hint = (root) => `Per riprendere: autopilota approva ${M} ${A.fingerprint(root, M).short}`;
const passReceipt = (root, id) => icm.check(icm.loadRun(root, M), id);

function seed(root, over = {}) {
  const st = {
    session: 's1', manifest: M, fingerprint: A.fingerprint(root, M).fingerprint, status: 'on', reason: null, prompt: 'p',
    promptAt: iso(Date.now()), pendingExpiresAt: iso(Date.now() + 10 * MIN), approvedAt: iso(Date.now()),
    expiresAt: iso(Date.now() + 60 * MIN), continuations: 0, maxContinuations: 8, tokenBase: 0, maxTokens: 3000000,
    attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null,
    version: 2, revision: 0, stopEpoch: 0, policyDigest: A.fingerprint(root, M).policyDigest,
    worktree: fs.realpathSync.native(root).replace(/\\/g, '/'), lastEventId: null, ...over,
  };
  A.writeState(root, 's1', st);
}

// Approva davvero via hook e conferma al primo Stop: restituisce l'uscita del primo Stop.
function approveAndStart(t, root) {
  const text = approveText(root);
  const file = trans(t, [human(text), asst()]);
  const out = stop.run(prompt(root, text, file), envOf(root));
  assert.equal(stateOf(root).status, 'pending');
  assert.match(out.hookSpecificOutput.additionalContext, /^Approvazione registrata/);
  return stop.run(stopEv(root, file), envOf(root));
}

test('C1: UserPromptSubmit salva la baseline prima di onPrompt e restituisce additionalContext', (t) => {
  const root = repo(t);
  const calls = [];
  const ap = {
    onPrompt(r, e, now) {
      calls.push({ r, e, now, baseline: fs.existsSync(policyRules.treeFile(root, 's1')) });
      return { message: 'ciao' };
    },
  };
  const event = prompt(root, 'qualcosa', 'x');
  assert.deepEqual(stop.run(event, envOf(root), ap), ctx('ciao'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].r, root);
  assert.equal(calls[0].e, event);
  assert.equal(typeof calls[0].now, 'number');
  assert.equal(calls[0].baseline, true);
  assert.equal(stop.run(event, envOf(root), { onPrompt: () => null }), null);
  assert.equal(stop.run(event, envOf(root), { onPrompt: () => ({}) }), null);
});

test('C1: i comandi autopilota passano dall\'hook; autopilota stop porta lo stato a off', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const file = trans(t, [human('x')]);
  assert.deepEqual(stop.run(prompt(root, 'autopilota stato', file), env), ctx('Autopilota: nessuno stato.'));
  assert.equal(stop.run(prompt(root, 'un prompt qualunque', file), env), null);
  approveAndStart(t, root);
  assert.equal(stateOf(root).status, 'on');
  assert.deepEqual(stop.run(prompt(root, 'autopilota stop', file), env), ctx('Autopilota fermato.'));
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, "stop dell'utente");
});

test('PostToolUse: aggiorna la baseline e non chiama l\'autopilota', (t) => {
  const root = repo(t);
  const ap = { onPrompt() { throw new Error('no'); }, onStop() { throw new Error('no'); } };
  assert.equal(stop.run(ev(root, 'PostToolUse', { tool_name: 'Agent' }), envOf(root), ap), null);
  assert.equal(fs.existsSync(policyRules.treeFile(root, 's1')), true);
  assert.equal(stop.run(ev(root, 'SessionStart'), envOf(root), ap), null);
});

test('C2: stopCheck ha la precedenza e onStop non viene chiamato', (t) => {
  const root = repo(t);
  const env = envOf(root);
  let called = 0;
  const ap = { onStop: () => { called += 1; return { systemMessage: 'ap' }; } };
  stop.run(prompt(root, 'ciao', 'x'), env, { onPrompt: () => null });
  write(root, 'src/nuovo.js', 'scritto dal coordinatore\n');
  const out = stop.run(stopEv(root, 'x'), env, ap);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /src\/nuovo\.js/);
  assert.equal(called, 0);
  assert.deepEqual(Object.keys(out), ['decision', 'reason']);
});

test('C2: senza blocco di stopCheck restituisce il risultato di onStop', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const seen = [];
  const reply = (v) => ({ onStop: (r, e, now) => { seen.push({ r, e, now }); return v; } });
  stop.run(prompt(root, 'ciao', 'x'), env, { onPrompt: () => null });
  const event = stopEv(root, 'x');
  assert.deepEqual(stop.run(event, env, reply({ systemMessage: 'm' })), { systemMessage: 'm' });
  assert.deepEqual(stop.run(event, env, reply({ decision: 'block', reason: 'r' })), { decision: 'block', reason: 'r' });
  assert.equal(stop.run(event, env, reply(null)), null);
  assert.equal(seen.length, 3);
  assert.equal(seen[0].r, root);
  assert.equal(seen[0].e, event);
  assert.equal(typeof seen[0].now, 'number');
});

test('C3: eccezioni dell\'autopilota assorbite, agent_id e policy assente restituiscono null', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const boom = { onPrompt() { throw new Error('x'); }, onStop() { throw new Error('x'); } };
  assert.equal(stop.run(prompt(root, 'ciao', 'x'), env, boom), null);
  assert.equal(fs.existsSync(policyRules.treeFile(root, 's1')), true, 'baseline salvata anche se onPrompt fallisce');
  assert.equal(stop.run(stopEv(root, 'x'), env, boom), null);
  assert.equal(stop.run(stopEv(root, 'x'), env, null), null, 'modulo assente');
  assert.equal(stop.run(prompt(root, 'ciao', 'x'), env, null), null);
  let called = 0;
  const spy = { onPrompt: () => { called += 1; return { message: 'm' }; }, onStop: () => { called += 1; return { systemMessage: 'm' }; } };
  assert.equal(stop.run(stopEv(root, 'x', { agent_id: 'w' }), env, spy), null);
  assert.equal(stop.run({ ...prompt(root, 'ciao', 'x'), agent_id: 'w' }, env, spy), null);
  assert.equal(stop.run(null, env, spy), null);
  assert.equal(called, 0);
  const bare = repo(t, false);
  assert.equal(stop.run(stopEv(bare, 'x'), envOf(bare), spy), null);
  assert.equal(stop.run(prompt(bare, 'ciao', 'x'), envOf(bare), spy), null);
  assert.equal(called, 0);
});

test('C3: stato corrotto o transcript illeggibile non bloccano con il modulo reale', (t) => {
  const root = repo(t);
  const env = envOf(root);
  seed(root);
  fs.writeFileSync(A.statePath(root, 's1'), '{non json');
  const file = trans(t, [human('x'), asst()]);
  assert.equal(stop.run(stopEv(root, file), env), null);
  assert.equal(stop.run(prompt(root, 'ciao', file), env), null);
  seed(root);
  const out = stop.run(stopEv(root, path.join(root, 'manca.jsonl')), env);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: transcript illeggibile. ${hint(root)}` });
  assert.equal(stateOf(root).status, 'paused');
});

test('C4: nessuna continuazione dopo un blocco porta a paused al successivo Stop', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const first = approveAndStart(t, root);
  assert.equal(first.decision, 'block');
  assert.match(first.reason, /\[ICM:\.icm\/demo\/run\.json\/01_doc\]/);
  assert.equal(stateOf(root).status, 'on');
  assert.deepEqual(stateOf(root).lastBlock.assistantCount, 1);
  const same = trans(t, [human('x'), asst()]);
  const out = stop.run(stopEv(root, same), env);
  assert.deepEqual(out, { systemMessage: `Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${hint(root)}` });
  assert.equal(stateOf(root).status, 'paused');
  assert.equal(stateOf(root).reason, 'continuazione interrotta da Claude Code');
});

test('C4: lo stesso al prompt successivo senza nuovi record assistant', (t) => {
  const root = repo(t);
  approveAndStart(t, root);
  const same = trans(t, [human('x'), asst()]);
  const out = stop.run(prompt(root, 'ancora?', same), envOf(root));
  assert.deepEqual(out, ctx(`Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${hint(root)}`));
  assert.equal(stateOf(root).status, 'paused');
});

test('C4: con nuovi record assistant la continuazione prosegue', (t) => {
  const root = repo(t);
  approveAndStart(t, root);
  const more = trans(t, [human('x'), ...many(3)]);
  const out = stop.run(stopEv(root, more), envOf(root));
  assert.equal(out.decision, 'block');
  assert.equal(stateOf(root).status, 'on');
  assert.equal(stateOf(root).continuations, 2);
});

test('C5: con una fase senza ricevuta mai done, Stop ripetuti danno block poi paused', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const statuses = [];
  const outs = [];
  outs.push(approveAndStart(t, root));
  statuses.push(stateOf(root).status);
  for (let k = 2; k <= 4; k += 1) {
    outs.push(stop.run(stopEv(root, trans(t, [human('x'), ...many(k)])), env));
    statuses.push(stateOf(root).status);
  }
  assert.deepEqual(outs.map((o) => (o ? (o.decision ? 'block' : 'msg') : 'null')), ['block', 'block', 'msg', 'null']);
  assert.deepEqual(statuses, ['on', 'on', 'paused', 'paused']);
  assert.equal(statuses.includes('done'), false);
  assert.equal(outs[2].systemMessage, `Autopilota in pausa: la fase 01_doc non avanza. ${hint(root)}`);
});

test('C5: la fase successiva dopo una ricevuta pass, done solo con tutte le ricevute pass', (t) => {
  const root = repo(t);
  const env = envOf(root);
  assert.equal(approveAndStart(t, root).decision, 'block');
  passReceipt(root, '01_doc');
  const mid = stop.run(stopEv(root, trans(t, [human('x'), ...many(2)])), env);
  assert.equal(mid.decision, 'block');
  assert.match(mid.reason, /\[ICM:\.icm\/demo\/run\.json\/02_doc\]/);
  assert.equal(stateOf(root).status, 'on');
  passReceipt(root, '02_doc');
  const end = stop.run(stopEv(root, trans(t, [human('x'), ...many(3)])), env);
  assert.deepEqual(end, { systemMessage: 'Autopilota: catena completata.' });
  assert.equal(stateOf(root).status, 'done');
});

test('C7: una notifica in waiting non porta a paused, un prompt umano si', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const file = trans(t, [human('x')]);
  const notif = '<task-notification>\n<tool-use-id>a</tool-use-id>\n</task-notification>';
  for (const text of [notif, 'Another Claude session sent a message: ciao']) {
    seed(root, { status: 'waiting', reason: 'deleghe in background: a' });
    assert.equal(stop.run(prompt(root, text, file), env), null);
    assert.equal(stateOf(root).status, 'waiting');
    assert.equal(stateOf(root).reason, 'deleghe in background: a');
  }
  assert.deepEqual(stop.run(prompt(root, 'ciao', file), env), ctx(`Autopilota in pausa: prompt dell'utente. ${hint(root)}`));
  assert.equal(stateOf(root).status, 'paused');
});

test('C2: un rapporto agent-message non cambia lo stato attraverso l hook', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const file = trans(t, [human('x')]);
  const rep = '<agent-message from="af33">\n[Subagent hand-back] final report';
  for (const status of ['on', 'waiting']) {
    for (const text of [rep, `${rep}\nautopilota stop`, `${rep}\n${approveText(root)}`]) {
      seed(root, { status });
      const before = JSON.stringify(stateOf(root));
      assert.equal(stop.run(prompt(root, text, file), env), null);
      assert.equal(JSON.stringify(stateOf(root)), before);
    }
  }
});

test('C7: un Stop con delega in background aperta mette waiting senza blocco', (t) => {
  const root = repo(t);
  seed(root);
  const launch = { type: 'user', message: { role: 'user', content: [{ tool_use_id: 'a', type: 'tool_result', content: [] }] }, toolUseResult: { status: 'async_launched' } };
  const out = stop.run(stopEv(root, trans(t, [human('x'), launch, asst()])), envOf(root));
  assert.equal(out, null);
  assert.equal(stateOf(root).status, 'waiting');
});

function fakeStdin(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-aphook-in-'));
  const file = path.join(dir, 'in.json');
  fs.writeFileSync(file, text);
  const fd = fs.openSync(file, 'r');
  t.after(() => { fs.closeSync(fd); fs.rmSync(dir, { recursive: true, force: true }); });
  return { fd };
}
const sink = () => { const chunks = []; return { chunks, write: (s) => { chunks.push(s); } }; };

test('main: legge stdin senza BOM, scrive solo un output non nullo ed esce senza errori', (t) => {
  const root = repo(t);
  const env = envOf(root);
  const out = sink();
  const BOM = String.fromCharCode(0xfeff);
  stop.main({ stdin: fakeStdin(t, BOM + JSON.stringify(prompt(root, 'autopilota stato', 'x'))), stdout: out, env });
  assert.deepEqual(out.chunks, [JSON.stringify(ctx('Autopilota: nessuno stato.'))]);
  const quiet = sink();
  stop.main({ stdin: fakeStdin(t, JSON.stringify(prompt(root, 'ciao', 'x'))), stdout: quiet, env });
  assert.deepEqual(quiet.chunks, []);
  const bad = sink();
  stop.main({ stdin: fakeStdin(t, '{non json'), stdout: bad, env });
  assert.deepEqual(bad.chunks, []);
  const none = sink();
  stop.main({ stdin: fakeStdin(t, 'null'), stdout: none, env });
  assert.deepEqual(none.chunks, []);
});

test('main: un errore di scrittura su stdout viene assorbito', (t) => {
  const root = repo(t);
  const stdout = { write() { throw new Error('EPIPE'); } };
  assert.doesNotThrow(() => stop.main({ stdin: fakeStdin(t, JSON.stringify(prompt(root, 'autopilota stato', 'x'))), stdout, env: envOf(root) }));
});

test('main: come processo, stdin reale e uscita 0', (t) => {
  const root = repo(t);
  const hook = path.join(kit, '.claude', 'hooks', 'coordinator-stop.cjs');
  const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(prompt(root, 'autopilota stato', 'x')), env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), JSON.stringify(ctx('Autopilota: nessuno stato.')));
});

test('main: stdin che arriva dopo l\'avvio del processo viene letto (niente EAGAIN)', async (t) => {
  const root = repo(t);
  const hook = path.join(kit, '.claude', 'hooks', 'coordinator-stop.cjs');
  const child = require('node:child_process').spawn(process.execPath, [hook], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const done = new Promise((resolve) => child.on('close', resolve));
  await new Promise((r) => setTimeout(r, 300));
  child.stdin.end(JSON.stringify(prompt(root, 'autopilota stato', 'x')));
  assert.equal(await done, 0);
  assert.equal(out, JSON.stringify(ctx('Autopilota: nessuno stato.')));
});

test('root del progetto: CLAUDE_PROJECT_DIR, poi event.cwd, poi process.cwd()', (t) => {
  const a = repo(t);
  const b = repo(t);
  const seen = [];
  const ap = { onPrompt: (r) => { seen.push(fs.realpathSync(r)); return null; } };
  const event = (cwd) => ({ hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: 'x', ...(cwd ? { cwd } : {}) });
  stop.run(event(b), { CLAUDE_PROJECT_DIR: a }, ap);
  stop.run(event(b), {}, ap);
  const prev = process.cwd();
  try {
    process.chdir(a);
    stop.run(event(), {}, ap);
  } finally { process.chdir(prev); }
  assert.deepEqual(seen, [fs.realpathSync(a), fs.realpathSync(b), fs.realpathSync(a)]);
});
