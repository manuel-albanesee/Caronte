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
// n record validi con lo stesso numero di chiamate interne (nella v2 ogni record costa 1 lettura, qualunque sia calls).
const many = (n, calls = 0, at = Date.now()) => Array.from({ length: n }, () => record(at, calls));
function addRecords(p, ...recs) { fs.mkdirSync(p.callsDir, { recursive: true }); fs.appendFileSync(p.calls, recs.join('')); }
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function state(p, session = 's1') {
  const dir = path.join(p.gitDir, 'caronte-routing');
  const file = path.join(dir, 'session-' + crypto.createHash('sha256').update(session).digest('hex').slice(0, 16) + '.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
const decision = out => out?.hookSpecificOutput?.permissionDecision ?? null;
const reason = out => out?.hookSpecificOutput?.permissionDecisionReason ?? '';
// Prima valutazione: inizializza ptcSeenOffset (fine del log); poi i record successivi si addebitano.
function started(t, env = {}) {
  const p = project(t);
  p.env = { ...p.env, ...env };
  assert.equal(budget.run(read(p, 'primo'), p.env), null);
  sleep(15);
  return p;
}

test('un record successivo a ptcSeenOffset entra nel budget: deny oltre 25 invocazioni in balanced', t => {
  const p = started(t);
  addRecords(p, ...many(30));
  const out = budget.run(read(p, 'b'), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reason(out), /ricerca-haiku/);
  assert.equal(typeof state(p).ptcSeenOffset, 'number');
});

test('in strict 12 invocazioni del runner superano 10', t => {
  const p = started(t, { CARONTE_DELEGATION: 'strict' });
  addRecords(p, ...many(12));
  assert.equal(decision(budget.run(read(p, 'b'), p.env)), 'deny');
});

test('un record con calls 30 vale 1 lettura, non 30: nessun deny', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 30));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
});

test('in strict un solo record con calls 30 non supera 10', t => {
  const p = started(t, { CARONTE_DELEGATION: 'strict' });
  addRecords(p, record(Date.now(), 30));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
});

test('tre record con calls 0, 1, 24 aggiungono 3 letture', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 0), record(Date.now(), 1), record(Date.now(), 24));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 3 + 1);
});

test('un record con calls 0 (piano fallito dopo l\'avvio) costa 1 lettura', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 0));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
});

test('F07 T17: una riga aggiunta dopo con at passato o uguale a un record già letto conta comunque', t => {
  const p = started(t);
  const at = Date.now();
  addRecords(p, record(at, 5));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
  addRecords(p, record(at, 5), record(at - 60000, 5));
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 3 + 2 + 1);
});

test('sotto soglia nessun deny e ogni record si somma a reads come 1', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 5), record(Date.now(), 5));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 2 + 1);
});

test('nessun doppio conteggio: due Read addebitano il record una sola volta', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 10), record(Date.now(), 10));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  const first = state(p);
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  const second = state(p);
  assert.equal(second.ptcSeenOffset, first.ptcSeenOffset);
  assert.equal(second.reads, first.reads + 1);
  assert.equal(first.reads, 1 + 2 + 1);
});

test('prima valutazione senza ptcSeenOffset: il log esistente non si addebita, si parte dalla fine', t => {
  const p = project(t);
  addRecords(p, record(Date.now() - 60000, 100), record(Date.now() - 1000, 100));
  assert.equal(budget.run(read(p, 'a'), p.env), null);
  assert.equal(state(p).reads, 1);
  assert.equal(state(p).ptcSeenOffset, fs.statSync(p.calls).size);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 2);
  addRecords(p, record(Date.now() - 60000, 1));
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 2 + 1 + 1);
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
  assert.equal(state(p).reads, 1 + 2 + 1);
});

test('riga malformata tra molti record validi: il deny viene dai record validi', t => {
  const p = started(t);
  addRecords(p, 'rotto\n', ...many(30));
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
  addRecords(p, ...many(30));
  sleep(15);
  budget.run({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: p.root, tool_name: 'Agent', tool_input: {} }, p.env);
  assert.equal(state(p).reads, 0);
  sleep(15);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1);
  // i record successivi alla delega tornano a contare
  addRecords(p, ...many(30));
  assert.equal(decision(budget.run(read(p, 'c'), p.env)), 'deny');
});

test('azzeramento con un nuovo turno: i record precedenti non si contano più', t => {
  const p = started(t);
  addRecords(p, ...many(30));
  sleep(15);
  suggest.run({ session_id: 's1', cwd: p.root, prompt: 'nuovo turno' }, { ...p.env, CARONTE_SKILL_MODE: 'off' });
  assert.equal(state(p).reads, 0);
  sleep(15);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1);
});

test('finestra nativeFlow in balanced: non si conta ma ptcSeenOffset avanza', t => {
  const p = started(t);
  suggest.run({ session_id: 's1', cwd: p.root, prompt: '/ecc:tdd aggiungi il caso limite' }, { ...p.env, CARONTE_SKILL_MODE: 'off' });
  sleep(15);
  addRecords(p, record(Date.now(), 100));
  const before = state(p);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  const after = state(p);
  assert.equal(after.reads, before.reads);
  assert.ok(after.ptcSeenOffset > before.ptcSeenOffset, 'ptcSeenOffset deve avanzare nella finestra');
});

test('Bash con il runner a budget esaurito: deny coordinator_budget', t => {
  const p = started(t);
  addRecords(p, ...many(30));
  const out = budget.run(bash(p, RUNNER), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reason(out), /ricerca-haiku/);
});

test('Bash generico a budget esaurito: nessun deny e nessun +1', t => {
  const p = started(t);
  addRecords(p, ...many(30));
  assert.equal(budget.run(bash(p, 'git status'), p.env), null);
  assert.equal(state(p).reads, 1 + 30);
  assert.equal(budget.run(bash(p, 'node .claude/routing/icm.cjs status .icm/x/run.json'), p.env), null);
  assert.equal(state(p).reads, 1 + 30);
});

test('Bash con il runner sotto budget: nessun deny e nessun +1', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 5));
  assert.equal(budget.run(bash(p, RUNNER), p.env), null);
  assert.equal(state(p).reads, 1 + 1);
});

test('Bash accumula i record nuovi senza doppio conteggio con la Read successiva', t => {
  const p = started(t);
  addRecords(p, record(Date.now(), 10));
  assert.equal(budget.run(bash(p, 'git status'), p.env), null);
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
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
  addRecords(p, ...many(30));
  for (const cmd of [
    'node tools/ptc-local/ptc-local.cjs piano.json; echo ok',
    'node tools/ptc-local/ptc-local.cjs piano.json | head',
    'echo $(node tools/ptc-local/ptc-local.cjs piano.json)',
    'cd tools/ptc-local && node ptc-local.cjs piano.json'
  ]) assert.equal(decision(budget.run(bash(p, cmd), p.env)), 'deny', cmd);
});

test('record con at nel futuro: conta una volta come ogni riga valida e non nasconde i successivi', t => {
  const p = started(t);
  addRecords(p, record(Date.now() + 3600000, 100));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1 + 1);
  sleep(15);
  addRecords(p, ...many(30));
  assert.equal(decision(budget.run(read(p, 'c'), p.env)), 'deny');
});

// ---- Soglie esatte e rami limite delle funzioni del budget toccate dal runner ----
function setPolicy(p, patch) {
  const file = path.join(p.root, '.claude', 'routing', 'policy.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  patch(data);
  fs.writeFileSync(file, JSON.stringify(data));
}
function setState(p, patch, session = 's1') {
  const dir = path.join(p.gitDir, 'caronte-routing');
  const file = path.join(dir, 'session-' + crypto.createHash('sha256').update(session).digest('hex').slice(0, 16) + '.json');
  fs.writeFileSync(file, JSON.stringify({ ...state(p, session), ...patch }) + '\n');
}
function withNow(t, now) {
  const real = Date.now;
  Date.now = () => now;
  t.after(() => { Date.now = real; });
}
const edit = (p, file, lines, tool = 'Edit') => ev(p, tool, { file_path: file, old_string: 'x', new_string: Array.from({ length: lines }, () => 'riga').join('\n') });

test('un record con at uguale a now è valido, conta una volta e la posizione arriva in fondo al log', t => {
  const p = started(t);
  const now = Date.now() + 100;
  withNow(t, now);
  addRecords(p, record(now, 1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
  assert.equal(state(p).ptcSeenOffset, fs.statSync(p.calls).size);
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1 + 1);
});

test('F07 T17: una riga PTC incompleta conta solo quando è completa', t => {
  const p = started(t);
  const full = record(Date.now(), 1);
  addRecords(p, full.slice(0, -1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1);
  assert.equal(state(p).ptcSeenOffset, 0);
  addRecords(p, '\n');
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 2 + 1 + 1);
  assert.equal(state(p).ptcSeenOffset, Buffer.byteLength(full));
  assert.equal(budget.run(read(p, 'd'), p.env), null);
  assert.equal(state(p).reads, 4 + 1);
});

test('F07 T17: un log PTC rifatto riparte da capo', t => {
  const p = started(t);
  addRecords(p, ...many(3));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 3 + 1);
  assert.ok(state(p).ptcSeenOffset > 0);
  fs.writeFileSync(p.calls, record(Date.now(), 1));
  assert.equal(budget.run(read(p, 'c'), p.env), null);
  assert.equal(state(p).reads, 5 + 1 + 1);
  assert.equal(state(p).ptcSeenOffset, fs.statSync(p.calls).size);
});

test('F07 T17: con policy corrotta si nega fuori da .claude/routing, si ripara dentro e i subagent non sono toccati', t => {
  const p = started(t);
  fs.writeFileSync(path.join(p.root, '.claude', 'routing', 'policy.json'), 'x');
  const target = path.join(p.root, 'src', 'a.js');
  for (const [tool, input] of [['Read', { file_path: target }], ['Grep', { pattern: 'x', path: path.join(p.root, 'src') }], ['Grep', { pattern: 'x' }],
    ['Edit', { file_path: target, old_string: 'a', new_string: 'b' }], ['Write', { file_path: target, content: 'x' }],
    ['MultiEdit', { file_path: target, edits: [] }], ['NotebookEdit', { notebook_path: path.join(p.root, 'n.ipynb'), new_source: 'x' }]]) {
    const out = budget.run(ev(p, tool, input), p.env);
    assert.equal(decision(out), 'deny', tool);
    assert.match(reason(out), /policy\.json illeggibile/, tool);
  }
  const policy = path.join(p.root, '.claude', 'routing', 'policy.json');
  assert.equal(budget.run(ev(p, 'Read', { file_path: policy }), p.env), null);
  assert.equal(budget.run(ev(p, 'Edit', { file_path: policy, old_string: 'x', new_string: '{}' }), p.env), null);
  assert.equal(budget.run(ev(p, 'Write', { file_path: path.join(p.root, '.claude', 'routing', 'nuovo.cjs'), content: 'x' }), p.env), null);
  assert.equal(budget.run(ev(p, 'Read', { file_path: target }, { agent_id: 'w1' }), p.env), null);
  assert.equal(budget.run(ev(p, 'Edit', { file_path: target, old_string: 'a', new_string: 'b' }, { agent_id: 'w1' }), p.env), null);
  assert.equal(budget.run(bash(p, 'ls'), p.env), null);
  assert.equal(budget.run(bash(p, RUNNER), p.env), null);
  assert.equal(budget.run(ev(p, 'Read', { file_path: target }, { hook_event_name: 'PostToolUse' }), p.env), null);
});

test('una riga JSON null o un record senza at sono ignorati', t => {
  const p = started(t);
  addRecords(p, 'null\n', '{"calls":1}\n', record(Date.now(), 1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
});

test('Bash del runner con reads == maxReads è negato, con reads == maxReads - 1 no', t => {
  const p = started(t);
  setState(p, { reads: 24 });
  assert.equal(budget.run(bash(p, RUNNER), p.env), null);
  setState(p, { reads: 25 });
  assert.equal(decision(budget.run(bash(p, RUNNER), p.env)), 'deny');
});

test('Bash senza tool_input: nessun deny e nessun crash', t => {
  const p = started(t);
  setState(p, { reads: 25 });
  assert.equal(budget.run({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: p.root, tool_name: 'Bash' }, p.env), null);
});

test('Grep con path esente (.claude/routing): non conta; con file_path esente e path non esente conta il file_path', t => {
  const p = started(t);
  assert.equal(budget.run(ev(p, 'Grep', { pattern: 'x', path: '.claude/routing' }), p.env), null);
  assert.equal(state(p).reads, 1);
  assert.equal(budget.run(ev(p, 'Read', { file_path: 'docs/x.md', path: 'src' }), p.env), null);
  assert.equal(state(p).reads, 1);
});

test('Skill del modello: esce subito, nessun addebito e ptcSeenOffset fermo', t => {
  const p = started(t);
  const before = state(p);
  addRecords(p, ...many(30));
  assert.equal(budget.run(ev(p, 'Skill', { skill: 'x' }), p.env), null);
  assert.deepEqual(state(p), before);
});

test('policy senza nativeFlow: i record si addebitano con finestra di 30 minuti predefinita', t => {
  const p = started(t);
  setPolicy(p, d => { delete d.nativeFlow; });
  addRecords(p, record(Date.now(), 1), record(Date.now(), 1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 2 + 1);
});

test('nativeFlow.windowMinutes 0: la finestra è chiusa, i record si addebitano', t => {
  const p = started(t);
  setPolicy(p, d => { d.nativeFlow.windowMinutes = 0; });
  setState(p, { nativeFlowAt: Date.now() - 60000 });
  sleep(15);
  addRecords(p, record(Date.now(), 1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1 + 1 + 1);
});

test('nativeFlow: a età pari alla finestra la procedura è ancora in corso (non si addebita)', t => {
  const p = started(t);
  setPolicy(p, d => { d.nativeFlow.windowMinutes = 0; });
  const now = Date.now() + 100;
  setState(p, { nativeFlowAt: now });
  withNow(t, now);
  addRecords(p, record(now, 1));
  assert.equal(budget.run(read(p, 'b'), p.env), null);
  assert.equal(state(p).reads, 1);
});

test('edit: soglia di righe esatta ammessa, oltre negata con messaggio completo', t => {
  const p = started(t);
  setPolicy(p, d => { d.coordinator.balanced.maxEditLines = 3; d.coordinator.balanced.maxEditFiles = 5; });
  assert.equal(budget.run(edit(p, 'src/a.js', 3), p.env), null);
  assert.equal(state(p).editLines, 3);
  const out = budget.run(edit(p, 'src/a.js', 1), p.env);
  assert.equal(decision(out), 'deny');
  assert.match(reason(out), /Modifica diretta oltre la soglia del coordinatore \(4\/3 righe, 1\/5 file in questo turno, policy balanced\)/);
  assert.match(reason(out), /Prepara il piano con node \.claude\/routing\/delivery\.cjs plan/);
  assert.match(reason(out), /preferendo lo specialista installato più adatto\. In un run ICM usa il profile della fase\./);
});

test('edit: soglia di file esatta ammessa, oltre negata anche con righe sotto soglia', t => {
  const p = started(t);
  setPolicy(p, d => { d.coordinator.balanced.maxEditLines = 100; d.coordinator.balanced.maxEditFiles = 2; });
  assert.equal(budget.run(edit(p, 'src/a.js', 1), p.env), null);
  assert.equal(budget.run(edit(p, 'src/b.js', 1, 'Write'), p.env), null);
  assert.deepEqual(state(p).editFiles, ['src/a.js', 'src/b.js']);
  assert.equal(decision(budget.run(edit(p, 'src/c.js', 1), p.env)), 'deny');
});

test('edit: con limite di righe superato ma file entro soglia è negato', t => {
  const p = started(t);
  setPolicy(p, d => { d.coordinator.balanced.maxEditLines = 1; d.coordinator.balanced.maxEditFiles = 5; });
  assert.equal(decision(budget.run(edit(p, 'src/a.js', 2), p.env)), 'deny');
});

test('NotebookEdit con file_path vuoto: non ricade su notebook_path', t => {
  const p = started(t);
  assert.equal(budget.run(ev(p, 'NotebookEdit', { file_path: '', notebook_path: 'src/n.ipynb', new_source: 'x' }), p.env), null);
});

test('policy.json illeggibile: letture e modifiche negate fuori da .claude/routing, per ogni forma del percorso', t => {
  const p = project(t);
  fs.writeFileSync(path.join(p.root, '.claude', 'routing', 'policy.json'), '{');
  const seen = (tool, input, extra) => decision(budget.run(ev(p, tool, input, extra), p.env));
  const inside = path.join('.claude', 'routing', 'policy.json');
  assert.deepEqual([{ file_path: inside }, { notebook_path: inside }, { path: '.claude/routing' }].map(input => seen('Edit', input)), [null, null, null]);
  assert.deepEqual([{ file_path: 'src/a.js' }, { file_path: '.claude/settings.json' }, { notebook_path: 'src/a.ipynb' }, { path: 'src' }, {}, undefined].map(input => seen('Grep', input)), Array(6).fill('deny'));
  assert.equal(seen('Read', { file_path: 'policy.json' }, { cwd: path.join(p.root, '.claude', 'routing') }), null);
  assert.equal(seen('Bash', { command: 'ls' }), null);
  assert.equal(seen('Read', { file_path: 'src/a.js' }, { hook_event_name: 'PostToolUse' }), null);
});

test('senza evento o con un subagent il controllo non decide; senza CLAUDE_PROJECT_DIR vale la cartella dell\'evento', t => {
  const p = project(t);
  fs.writeFileSync(path.join(p.root, '.claude', 'routing', 'policy.json'), '{');
  assert.equal(budget.run(null, p.env), null);
  assert.equal(budget.run(read(p, 'a', { agent_id: 'w1' }), p.env), null);
  assert.equal(decision(budget.run(read(p), {})), 'deny');
  assert.equal(decision(budget.run(read(p, 'a', { cwd: os.tmpdir() }), p.env)), 'deny');
});

test('solo la delega del coordinatore azzera le letture; un nuovo turno riparte da zero', t => {
  const p = started(t), post = (tool_name, extra) => budget.run({ ...ev(p, tool_name, {}, extra), hook_event_name: 'PostToolUse' }, p.env);
  post('Read');
  post('Agent', { agent_id: 'w1' });
  assert.equal(state(p).reads, 1);
  post('Agent');
  assert.equal(state(p).reads, 0);
  budget.run(read(p, 'b'), p.env);
  const before = state(p);
  assert.equal(before.reads, 1);
  const file = path.join(p.gitDir, 'caronte-routing', fs.readdirSync(path.join(p.gitDir, 'caronte-routing')).find(name => name.startsWith('session-')));
  fs.writeFileSync(file, JSON.stringify({ ...before, editLines: 5, editFiles: ['src/a.js'] }));
  suggest.run({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: p.root, prompt: 'avanti' }, p.env);
  const { turn, reads, editLines, editFiles } = state(p);
  assert.deepEqual({ turn, reads, editLines, editFiles }, { turn: before.turn + 1, reads: 0, editLines: 0, editFiles: [] });
});
