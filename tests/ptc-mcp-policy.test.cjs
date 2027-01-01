const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
// Isola la suite dalla configurazione dello sviluppatore.
for (const key of ['CARONTE_PTC_MCP', 'CARONTE_ECC_FULL', 'CARONTE_DELEGATION', 'CLAUDE_CODE_SUBAGENT_MODEL']) delete process.env[key];
for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_')) delete process.env[key];
const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config ptc-mcp-policy-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
const budget = require('../.claude/hooks/coordinator-budget.cjs');
const policyRules = require('../.claude/routing/policy.cjs');
const { install } = require('../install.cjs');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
test.after(() => fs.rmSync(configDir, { recursive: true, force: true }));

const kit = path.resolve(__dirname, '..');
const enforceHook = path.join(kit, '.claude', 'hooks', 'enforce-worker.cjs');
const RUN = 'mcp__ptc__ptc_run';
const VALIDATE = 'mcp__ptc__ptc_validate';

// ---- Harness del budget (come tests/ptc-local-budget.test.cjs) ----
function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte ptc-mcp-policy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  const gitDir = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const callsDir = path.join(gitDir, 'claude-routing-work', 'ptc-local');
  return { root, gitDir, calls: path.join(callsDir, 'calls.jsonl'), callsDir, env: { CLAUDE_PROJECT_DIR: root } };
}
const ev = (p, tool_name, tool_input, extra = {}) => ({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: p.root, tool_name, tool_input, ...extra });
const read = (p, n = 'a') => ev(p, 'Read', { file_path: 'src/' + n + '.js' });
const ptcRun = p => ev(p, RUN, { plan: { calls: [] } });
const ptcValidate = p => ev(p, VALIDATE, { plan: { calls: [] } });
const record = (at, calls) => JSON.stringify({ at, calls, planHash: 'h' }) + '\n';
const many = (n, calls = 0, at = Date.now()) => Array.from({ length: n }, () => record(at, calls));
function addRecords(p, ...recs) { fs.mkdirSync(p.callsDir, { recursive: true }); fs.appendFileSync(p.calls, recs.join('')); }
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function stateFile(p, session = 's1') {
  return path.join(p.gitDir, 'caronte-routing', 'session-' + crypto.createHash('sha256').update(session).digest('hex').slice(0, 16) + '.json');
}
const state = p => JSON.parse(fs.readFileSync(stateFile(p), 'utf8'));
const setState = (p, patch) => fs.writeFileSync(stateFile(p), JSON.stringify({ ...state(p), ...patch }) + '\n');
const decision = out => out?.hookSpecificOutput?.permissionDecision ?? null;
const reasonOf = out => out?.hookSpecificOutput?.permissionDecisionReason ?? '';
// Prima valutazione: inizializza ptcSeenAt (reads = 1).
function started(t) {
  const p = project(t);
  assert.equal(budget.run(read(p, 'primo'), p.env), null);
  sleep(15);
  return p;
}
function codeOf(fn) { try { fn(); } catch (error) { return error.reason; } return null; }

const SCOPE_TEXT = "Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio. Delega l'aggregazione (icm_summary, file_stats, multi_grep) a ricerca-haiku (ROUTING: ricerca) oppure usa Read, Grep o Glob.";
const BUDGET_TAIL = 'Il coordinatore non usa mcp__ptc__ptc_run: per aggregazioni (icm_summary, file_stats, multi_grep) delega a un agent di sola lettura.';

test('(1) ptc_run del coordinatore e sempre negato con ptc_scope, anche con reads 0, in nativeFlow e senza stato', t => {
  const p = started(t);
  const policy = policyRules.load(p.root, p.env);
  for (const reads of [0, 1, 24, 25]) {
    setState(p, { reads });
    const out = budget.run(ptcRun(p), p.env);
    assert.equal(decision(out), 'deny', 'reads ' + reads);
    assert.equal(reasonOf(out), SCOPE_TEXT);
    assert.equal(codeOf(() => policyRules.coordinatorPre(policy, p.root, ptcRun(p))), 'ptc_scope');
  }
  setState(p, { reads: 0, nativeFlowAt: Date.now() });
  assert.equal(decision(budget.run(ptcRun(p), p.env)), 'deny');
  const q = project(t);
  assert.equal(codeOf(() => policyRules.coordinatorPre(policyRules.load(q.root, q.env), q.root, ptcRun(q))), 'ptc_scope');
  // Un subagent (agent_id presente) non riceve il diniego del coordinatore.
  assert.equal(codeOf(() => policyRules.coordinatorPre(policy, p.root, { ...ptcRun(p), agent_id: 'w1' })), null);
  // Il budget esaurito resta negato per Read, con coordinator_budget.
  setState(p, { reads: 25, nativeFlowAt: 0 });
  assert.equal(codeOf(() => policyRules.coordinatorPre(policy, p.root, read(p, 'x'))), 'coordinator_budget');
});

test('(2) ptc_validate non e mai negato dal budget e non costa', t => {
  const p = started(t);
  setState(p, { reads: 25 });
  assert.equal(budget.run(ptcValidate(p), p.env), null);
  setState(p, { reads: 1000 });
  assert.equal(budget.run(ptcValidate(p), p.env), null);
  assert.equal(state(p).reads, 1000);
});

test('(3) i record di calls.jsonl valgono 1 lettura ciascuno, anche con 30 chiamate interne (CLI via Bash e Read)', t => {
  const cli = p => ev(p, 'Bash', { command: 'node tools/ptc-local/ptc-local.cjs piano.json' });
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  assert.equal(budget.run(cli(p), p.env), null);
  assert.equal(state(p).reads, 1 + 1);
  sleep(15);
  // 30 record da 30 chiamate interne portano oltre maxReads: l'addebito scatta alla Read successiva.
  addRecords(p, ...many(30, 30));
  assert.equal(decision(budget.run(read(p, 'c'), p.env)), 'deny');
  assert.equal(state(p).reads, 1 + 1 + 30 + 1);
  assert.equal(decision(budget.run(cli(p), p.env)), 'deny');
  // La stessa cosa vale per un record con 30 chiamate interne in un budget lontano dal limite.
  const q = started(t);
  addRecords(q, record(Date.now(), 30));
  assert.equal(budget.run(read(q, 'b'), q.env), null);
  assert.equal(state(q).reads, 1 + 1 + 1);
});

// ---- Harness dell'enforcing (come tests/isolation-enforce.test.cjs) ----
function baseEnv() {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir };
  for (const key of Object.keys(env)) if (key.startsWith('CARONTE_')) delete env[key];
  return env;
}
function isolatedEnv() {
  return {
    ...baseEnv(), CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
    CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'),
    CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit),
  };
}
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-ptc-enforce-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
  return dir;
}
function enforce(root, env, event) {
  // Policy-only hook fixture; no tool is executed and the real host guard is tested separately.
  env = { ...env, NODE_OPTIONS: '--require=' + path.join(kit, 'tests/helpers/route-policy-preload.cjs'), CARONTE_TEST_POLICY_EFFECTS: [RUN, VALIDATE, 'mcp__ptc__altro'].join(',') };
  const result = spawnSync(process.execPath, [enforceHook], {
    cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify({ session_id: 's', cwd: root, ...event }), encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}
const worker = (type, tool_name, tool_input = {}) => ({ agent_id: 'w1', agent_type: type, tool_name, tool_input });
const denied = d => { assert.ok(d, 'atteso diniego, uscita vuota'); assert.equal(d.permissionDecision, 'deny'); };
const workers = ['ricerca-haiku', 'Explore'];

test('(4) worker non isolati ricerca-haiku ed Explore: ptc_run e ptc_validate ammessi', t => {
  const root = temporary(t), env = baseEnv();
  for (const type of workers) for (const tool of [RUN, VALIDATE]) assert.equal(enforce(root, env, worker(type, tool, { plan: {} })), null, type + ' ' + tool);
});

test('(5) con isolamento strict ptc_run e ptc_validate sono negati ai worker', t => {
  const root = temporary(t), env = isolatedEnv();
  for (const type of workers) for (const tool of [RUN, VALIDATE]) denied(enforce(root, env, worker(type, tool, { plan: {} })));
});

test('(6) mcp__ptc__altro e negato con e senza strict', t => {
  const root = temporary(t);
  for (const env of [baseEnv(), isolatedEnv()]) {
    for (const type of workers) denied(enforce(root, env, worker(type, 'mcp__ptc__altro', {})));
  }
});

test('(7) il hook non emette mai additionalContext ne deny sotto soglia (nessun suggerimento)', t => {
  const p = project(t);
  for (const n of ['a', 'b', 'c', 'd']) assert.equal(budget.run(read(p, n), p.env), null, n);
  const q = project(t);
  assert.equal(budget.run(read(q, 'a'), q.env), null);
  assert.equal(budget.run(read(q, 'b'), q.env), null);
  assert.equal(budget.run(ev(q, 'Bash', { command: 'git status' }), q.env), null);
  const denied7 = budget.run(ptcRun(q), q.env);
  assert.equal(decision(denied7), 'deny');
  assert.equal(denied7.hookSpecificOutput.permissionDecisionReason, SCOPE_TEXT);
  assert.equal(denied7.hookSpecificOutput.additionalContext, undefined);
  assert.equal(budget.run(ptcValidate(q), q.env), null);
  assert.equal(state(q).reads, 2);
});

test('(8) il matcher del sample intercetta ptc_run, Read, Bash e non ptc_validate; install lo propaga identico', t => {
  const sample = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'settings.routing.example.json'), 'utf8'));
  const budgetEntries = hooks => (hooks.PreToolUse || []).filter(e => (e.hooks || []).some(h => /coordinator-budget/.test([h.command, ...(h.args || [])].join(' '))));
  const sampleEntries = budgetEntries(sample.hooks);
  assert.ok(sampleEntries.length > 0);
  const hits = (name, entries) => entries.some(e => new RegExp(e.matcher).test(name));
  assert.ok(hits(RUN, sampleEntries));
  assert.ok(hits('Read', sampleEntries));
  assert.ok(hits('Bash', sampleEntries));
  assert.ok(!hits(VALIDATE, sampleEntries));

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte ptc-mcp-matcher-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  install(root, false, null, true);
  const installed = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'));
  const installedEntries = budgetEntries(installed.hooks);
  assert.deepEqual(installedEntries.map(e => e.matcher), sampleEntries.map(e => e.matcher));
  assert.ok(hits(RUN, installedEntries) && hits('Read', installedEntries) && hits('Bash', installedEntries));
  assert.ok(!hits(VALIDATE, installedEntries));
  // Gli altri hook hanno gli stessi matcher del sample, evento per evento.
  const matchers = hooks => Object.fromEntries(Object.entries(hooks).map(([name, list]) => [name, list.map(e => e.matcher)]));
  const expected = matchers(sample.hooks), actual = matchers(installed.hooks);
  for (const name of Object.keys(expected)) assert.deepEqual(actual[name], expected[name], name);
});

test('(9) il messaggio di readBudgetError dice che il coordinatore non usa ptc_run', t => {
  const p = started(t);
  setState(p, { reads: 25 });
  const out = budget.run(read(p, 'z'), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reasonOf(out), /non usa mcp__ptc__ptc_run/);
  assert.ok(reasonOf(out).endsWith(BUDGET_TAIL));
  assert.ok(!reasonOf(out).includes('Per fan-out'));
});

const allowedTypes = ['ricerca-haiku', 'Explore', 'decisione-opus', 'ecc-typescript-reviewer', 'ecc-java-reviewer', 'ecc-csharp-reviewer', 'ecc-code-reviewer'];
const deniedTypes = ['implementazione-haiku', 'implementazione-sonnet', 'ecc-tdd-guide', 'ecc-build-error-resolver', 'ecc-java-build-resolver', 'ricerca-web-haiku', 'general-purpose', 'plugin:x', '', undefined];

test('(10) tabella agent x tool: ammessi i lettori senza Bash, negati gli altri con il testo esatto', t => {
  const root = temporary(t), env = baseEnv();
  for (const tool of [RUN, VALIDATE]) {
    for (const type of allowedTypes) assert.equal(enforce(root, env, worker(type, tool, { plan: {} })), null, type + ' ' + tool);
    for (const type of deniedTypes) {
      const d = enforce(root, env, worker(type, tool, { plan: {} }));
      denied(d);
      // ricerca-web-haiku è negato prima, dal proprio controllo di sola lettura web.
      if (type === 'ricerca-web-haiku') { assert.ok(d.permissionDecisionReason.includes('strumento non consentito (' + tool + ')')); continue; }
      assert.ok(d.permissionDecisionReason.includes('Strumento PTC riservato agli agent di sola lettura senza Bash: negato a ' + type + ' (' + tool + ').'), String(type) + ' ' + tool + ' ' + d.permissionDecisionReason);
    }
  }
});

test('(11) in strict ptc_run e ptc_validate sono negati a tutti i tipi', t => {
  const root = temporary(t), env = isolatedEnv();
  for (const tool of [RUN, VALIDATE]) for (const type of [...allowedTypes, ...deniedTypes]) denied(enforce(root, env, worker(type, tool, { plan: {} })));
});

test('(12) nessun agent con Bash dichiara mcp__ptc__ nel frontmatter', () => {
  const dir = path.join(kit, '.claude', 'agents');
  let withBash = 0;
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.md'))) {
    const line = (fs.readFileSync(path.join(dir, f), 'utf8').match(/^tools:.*$/m) || [''])[0];
    if (/\bBash\b/.test(line)) { withBash += 1; assert.ok(!line.includes('mcp__ptc__'), f); }
  }
  assert.ok(withBash >= 5);
});

// ---- Copertura in-process di enforcePtcMcp e confine esatto del budget ----
const { enforceWorker } = require('../.claude/routing/delivery.cjs');
const inProcess = (root, type, tool_name) => () => enforceWorker(root, { agent_id: 'w1', agent_type: type, tool_name, tool_input: {}, session_id: 's', cwd: root });
function withIsolation(t) {
  const saved = {};
  const env = isolatedEnv();
  for (const key of Object.keys(env).filter(k => k.startsWith('CARONTE_'))) { saved[key] = process.env[key]; process.env[key] = env[key]; }
  t.after(() => { for (const key of Object.keys(saved)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } });
}

test('(13) il confine del budget e esatto: con reads 24 la Read che porta a 25 e ammessa, la successiva e negata', t => {
  const p = started(t);
  setState(p, { reads: 24 });
  assert.equal(budget.run(read(p, 'u'), p.env), null);
  assert.equal(state(p).reads, 25);
  assert.equal(decision(budget.run(read(p, 'v'), p.env)), 'deny');
});

test('(14) enforceWorker in-process: testi esatti dei dinieghi PTC e ricaduta sui controlli successivi', t => {
  const effects = require('../.claude/routing/formal/effects.cjs'), real = effects.ensureEffect;
  t.mock.method(effects, 'ensureEffect', (root, name) => [RUN, VALIDATE, 'mcp__ptc__altro'].includes(name) ? undefined : real(root, name));
  const root = temporary(t);
  assert.throws(inProcess(root, 'ricerca-haiku', 'mcp__ptc__altro'), { message: 'Strumento ptc non riconosciuto negato al worker (mcp__ptc__altro).' });
  assert.throws(inProcess(root, 'implementazione-sonnet', RUN), { message: 'Strumento PTC riservato agli agent di sola lettura senza Bash: negato a implementazione-sonnet (' + RUN + ').' });
  assert.equal(inProcess(root, 'ricerca-haiku', RUN)(), undefined);
  assert.equal(inProcess(root, 'Explore', VALIDATE)(), undefined);
  // Un tool non ptc non e ammesso da enforcePtcMcp: i controlli successivi lo negano.
  assert.throws(inProcess(root, 'ricerca-haiku', 'Bash'), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  withIsolation(t);
  const message = tool => 'Modalità isolata: il runner PTC legge la root reale, non la copia del worker; strumento negato (' + tool + ').';
  for (const tool of [RUN, VALIDATE]) assert.throws(inProcess(root, 'ricerca-haiku', tool), { message: message(tool) });
});

test('guard reale nega PTC senza host attendibile, senza eseguire il tool', t => {
  const root = temporary(t), event = worker('ricerca-haiku', RUN, { plan: {} });
  const result = spawnSync(process.execPath, [enforceHook], { cwd: root, env: { ...baseEnv(), CLAUDE_PROJECT_DIR: root }, input: JSON.stringify({ session_id: 's', cwd: root, ...event }), encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason, /host e verificatore non separati/);
});
