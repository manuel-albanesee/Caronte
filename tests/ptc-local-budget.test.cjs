const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
// Isola la suite dalla configurazione dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config ptc-'));
process.env.CLAUDE_CONFIG_DIR = configDir;
const budget = require('../.claude/hooks/coordinator-budget.cjs');
const suggest = require('../.claude/hooks/suggest-skills.cjs');
test.after(() => fs.rmSync(configDir, { recursive: true, force: true }));

const kit = path.resolve(__dirname, '..');
const RUNNER = 'node tools/ptc-local/ptc-local.cjs --plan plan.json';

function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte ptc-budget-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  const gitDir = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const callsDir = path.join(gitDir, 'claude-routing-work', 'ptc-local');
  return { root, gitDir, calls: path.join(callsDir, 'calls.jsonl'), callsDir, env: { CLAUDE_PROJECT_DIR: root } };
}
const ev = (p, tool_name, tool_input, extra = {}) => ({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: p.root, tool_name, tool_input, ...extra });
const read = (p, n = 'a', extra = {}) => ev(p, 'Read', { file_path: 'src/' + n + '.js' }, extra);
const bash = (p, command, extra = {}) => ev(p, 'Bash', { command }, extra);
const record = (at, calls) => JSON.stringify({ at, calls, planHash: 'h' }) + '\n';
function addRecords(p, ...recs) { fs.mkdirSync(p.callsDir, { recursive: true }); fs.appendFileSync(p.calls, recs.join('')); }
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function state(p, session = 's1') {
  const dir = path.join(p.gitDir, 'caronte-routing');
  const file = path.join(dir, 'session-' + crypto.createHash('sha256').update(session).digest('hex').slice(0, 16) + '.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
const decision = out => out?.hookSpecificOutput?.permissionDecision ?? null;
const reason = out => out?.hookSpecificOutput?.permissionDecisionReason ?? '';
// Prima valutazione: inizializza ptcSeenAt; poi i record successivi si addebitano.
function started(t, env = {}) {
  const p = project(t);
  p.env = { ...p.env, ...env };
  assert.equal(budget.run(read(p, 'primo'), p.env), null);
  sleep(15);
  return p;
}

test('un record successivo a ptcSeenAt entra nel budget: deny oltre 25 in balanced', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  const out = budget.run(read(p, 'b'), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reason(out), /ricerca-haiku/);
  assert.equal(typeof state(p).ptcSeenAt, 'number');
});

test('in strict 30 chiamate interne superano 10', t => {
  const p = started(t, { CARONTE_DELEGATION: 'strict' });
  addRecords(p, record(Date.now(), 30));
  assert.equal(decision(budget.run(read(p, 'b'), p.env)), 'deny');
});

test('sotto soglia nessun deny e le chiamate si sommano a reads', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 5));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 5 + 1);
});

test('nessun doppio conteggio: due Read addebitano il record una sola volta', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 10));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  const first = state(p);
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  const second = state(p);
  assert.equal(second.ptcSeenAt, first.ptcSeenAt);
  assert.equal(second.reads, first.reads + 1);
  assert.equal(first.reads, 1 + 10 + 1);
});

test('prima valutazione senza ptcSeenAt: i record vecchi non si addebitano', t => {
  const p = project(t);
  addRecords(p, record(Date.now() - 60000, 100), record(Date.now() - 1000, 100));
  assert.equal(budget.run(read(p, 'a'), p.env), null);
  assert.equal(state(p).reads, 1);
  assert.equal(typeof state(p).ptcSeenAt, 'number');
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 2);
});

test('file assente: nessun deny e nessun errore', t => {
  const p = started(t);
  assert.equal(fs.existsSync(p.calls), false);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 2);
});

test('riga malformata: si salta e le righe valide si contano', t => {
  const p = started(t);
  const at = Date.now();
  addRecords(p, record(at, 3), 'non json {{{\n', '{"at":"x","calls":"y"}\n', record(at, 4));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 3 + 4 + 1);
});

test('riga malformata con record valido grande: il deny viene dai record validi', t => {
  const p = started(t);
  addRecords(p, 'rotto\n', record(Date.now(), 30));
  assert.equal(decision(budget.run(read(p, 'b'), p.env)), 'deny');
});

test('file illeggibile (cartella al posto del file): fail open', t => {
  const p = started(t);
  fs.mkdirSync(p.calls, { recursive: true });
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(budget.run(grep(p), p.env), null);
  assert.equal(state(p).reads, 3);
});
const grep = p => ev(p, 'Grep', { pattern: 'x', path: 'src' });

test('azzeramento dopo Agent (PostToolUse): i record precedenti non si contano più', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  sleep(15);
  budget.run({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: p.root, tool_name: 'Agent', tool_input: {} }, p.env);
  assert.equal(state(p).reads, 0);
  sleep(15);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1);
  // i record successivi alla delega tornano a contare
  addRecords(p, record(Date.now(), 30));
  assert.equal(decision(budget.run(read(p, 'c'), p.env)), 'deny');
});

test('azzeramento con un nuovo turno: i record precedenti non si contano più', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  sleep(15);
  suggest.run({ session_id: 's1', cwd: p.root, prompt: 'nuovo turno' }, { ...p.env, CARONTE_SKILL_MODE: 'off' });
  assert.equal(state(p).reads, 0);
  sleep(15);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1);
});

test('finestra nativeFlow in balanced: non si conta ma ptcSeenAt avanza', t => {
  const p = started(t);
  suggest.run({ session_id: 's1', cwd: p.root, prompt: '/ecc:tdd aggiungi il caso limite' }, { ...p.env, CARONTE_SKILL_MODE: 'off' });
  sleep(15);
  addRecords(p, record(Date.now(), 100));
  const before = state(p);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  const after = state(p);
  assert.equal(after.reads, before.reads);
  assert.ok(after.ptcSeenAt > before.ptcSeenAt, 'ptcSeenAt deve avanzare nella finestra');
});

test('Bash con il runner a budget esaurito: deny coordinator_budget', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  const out = budget.run(bash(p, RUNNER), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reason(out), /ricerca-haiku/);
});

test('Bash generico a budget esaurito: nessun deny e nessun +1', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  assert.equal(budget.run(bash(p, 'git status'), p.env), null);
  assert.equal(state(p).reads, 1 + 30);
  assert.equal(budget.run(bash(p, 'node .claude/routing/icm.cjs status .icm/x/run.json'), p.env), null);
  assert.equal(state(p).reads, 1 + 30);
});

test('Bash con il runner sotto budget: nessun deny e nessun +1', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 5));
  assert.equal(budget.run(bash(p, RUNNER), p.env), null);
  assert.equal(state(p).reads, 1 + 5);
});

test('Bash accumula i record nuovi senza doppio conteggio con la Read successiva', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 10));
  assert.equal(budget.run(bash(p, 'git status'), p.env), null);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 10 + 1);
});

test('evento con agent_id: nessun accumulo e nessun deny', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 100));
  const before = state(p);
  assert.equal(budget.run(read(p, 'b', { agent_id: 'worker' }), p.env), null);
  assert.equal(budget.run(bash(p, RUNNER, { agent_id: 'worker' }), p.env), null);
  assert.deepEqual(state(p), before);
});

test('il matcher PreToolUse di coordinator-budget include Bash, Read e Grep', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'settings.routing.example.json'), 'utf8'));
  const entries = (settings.hooks.PreToolUse || []).filter(e => (e.hooks || []).some(h => /coordinator-budget/.test([h.command, ...(h.args || [])].join(' '))));
  assert.ok(entries.length > 0, 'hook coordinator-budget assente in PreToolUse');
  const tools = new Set(entries.flatMap(e => String(e.matcher).split(/[^A-Za-z]+/)));
  for (const name of ['Bash', 'Read', 'Grep']) assert.ok(tools.has(name), 'matcher senza ' + name);
});

test('Bash a budget esaurito: il runner è negato con ;, |, $() e cd && davanti', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  for (const cmd of [
    'node tools/ptc-local/ptc-local.cjs piano.json; echo ok',
    'node tools/ptc-local/ptc-local.cjs piano.json | head',
    'echo $(node tools/ptc-local/ptc-local.cjs piano.json)',
    'cd tools/ptc-local && node ptc-local.cjs piano.json'
  ]) assert.equal(decision(budget.run(bash(p, cmd), p.env)), 'deny', cmd);
});

test('record con at nel futuro: scartato, non nasconde i record validi successivi', t => {
  const p = started(t);
  addRecords(p, record(Date.now() + 3600000, 100));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1);
  sleep(15);
  addRecords(p, record(Date.now(), 30));
  assert.equal(decision(budget.run(read(p, 'c'), p.env)), 'deny');
});
