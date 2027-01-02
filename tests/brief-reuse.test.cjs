'use strict';
// Metadato RIUSO del validatore delle deleghe: regole R1-R8, ammessi, registrazione e ricerca mai avviata.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { makeIndex } = require('./helpers/fsr-index.cjs');
const { inputMetadata, validate, hookOutput, reuseHint, parseReuse, parseReuseRef, insideRoot, checkReuse, checkReuseRef, recordReuse } = require('../.claude/hooks/validate-agent-brief.cjs');
const delivery = require('../.claude/routing/delivery.cjs');

const kit = path.resolve(__dirname, '..');
const saved = {};
const ENV = ['CARONTE_ECC_FULL', 'CARONTE_DELEGATION', 'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CONFIG_DIR', 'CARONTE_SKILL_INDEX',
  'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'];
for (const k of ENV) saved[k] = process.env[k];
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : os.devNull, GIT_CONFIG_NOSYSTEM: '1',
});
const fsrDir = makeIndex();
const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-reuse-cfg-'));
process.env.CARONTE_SKILL_INDEX = fsrDir;
process.env.CLAUDE_CONFIG_DIR = cfgDir;
test.after(() => {
  fs.rmSync(fsrDir, { recursive: true, force: true });
  fs.rmSync(cfgDir, { recursive: true, force: true });
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const SEARCH = 'tools/ptc-local/reuse-search.cjs';
const R1 = 'Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>.';
const CITA = ' Cita un componente del progetto oppure il motivo per cui nessuno va bene.';
const CERCA = ' Cerca prima con: node tools/ptc-local/reuse-search.cjs "<obiettivo>".';
const R3 = 'RIUSO: nessuno richiede un motivo di almeno 3 parole.';
const R4 = (text) => `RIUSO non valido: ${text}. Usa <percorso>#<simbolo>, percorsi relativi separati da virgola.`;
const R5 = 'RIUSO accetta al massimo 3 componenti.';

function temporary(t) {
  const p = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'brief-reuse-')));
  t.after(() => fs.rmSync(p, { recursive: true, force: true }));
  return p;
}
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
// Radice con i file citabili.
function tree(t) {
  const root = temporary(t);
  write(root, 'src/a.js', 'function parseArgs() {}\n');
  write(root, 'tools/x.py', 'def load():\n  pass\n');
  write(root, 'src/d.js', 'const $x = 1;\nmodule.exports.run = 2;\n');
  return root;
}
function repo(t) {
  const root = tree(t);
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  git('init', '-q');
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  write(root, 'input.txt', 'a');
  write(root, 'contract-a.md', 'A');
  write(root, 'out-a.txt', 'A');
  write(root, 'src.js', 'module.exports = 0;\n');
  write(root, 'tests/t.test.cjs', "require('node:test')('t', () => {});\n");
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'test-w', stages: [
    { id: 'a', class: 'regressione', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['src.js', 'tests/t.test.cjs'], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  git('add', '.');
  git('commit', '-qm', 'base');
  return { root, state: path.join(git('rev-parse', '--absolute-git-dir').trim(), 'claude-routing-work') };
}
// Delega di scrittura con piano vero; `meta` sono righe di INPUT (RIUSO compreso).
function delegate(r, meta = '') {
  const profile = 'ecc-tdd-guide';
  const planned = delivery.plan(r.root, { profile, files: ['src.js', 'tests/t.test.cjs'], tests: [{ runner: 'node', file: 'tests/t.test.cjs', because: 'regressione' }] });
  const prompt = ['OBIETTIVO: correggi src.js', 'INPUT: nessuno', 'ICM_RUN: .icm/task/run.json', 'ICM_STAGE: a', 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []', meta,
    'FATTI: una correzione', 'VINCOLI: modifica src.js', 'ROUTING: regressione', 'CAPABILITY: write', 'REVIEW_ID: ' + planned.id,
    'USCITA: esito', 'VERIFICA: test mirato'].filter(Boolean).join('\n');
  return { id: planned.id, event: { tool_name: 'Agent', session_id: 's1', tool_input: { subagent_type: profile, prompt } } };
}
function reading() {
  const prompt = ['OBIETTIVO: leggi src.js', 'INPUT: nessuno', 'ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []', 'FATTI: nessuno', 'VINCOLI: sola lettura', 'ROUTING: ricerca', 'USCITA: esito', 'VERIFICA: letto'].join('\n');
  return { tool_name: 'Agent', session_id: 's1', tool_input: { subagent_type: 'ricerca-haiku', prompt } };
}

// Fixture della sola policy di brief: nessuna esecuzione di tool protetti.
function policyHost(t) {
  const effects = require('../.claude/routing/formal/effects.cjs');
  for (const method of ['ensureEffect', 'checkEffect']) {
    const real = effects[method];
    t.mock.method(effects, method, (root, name) => name === 'host.apply' ? undefined : real(root, name));
  }
}
// ---------------------------------------------------------------- tramite validate / hookOutput
test('T1 scrittura leggera senza RIUSO, radice senza strumento: R1 con suggerimento Cita', (t) => {
  policyHost(t);
  const r = repo(t);
  assert.throws(() => validate(delegate(r, 'LAVORO_LEGGERO: piccolo').event, r.root), { message: R1 + CITA });
});
test('T2 scrittura senza RIUSO, radice con strumento: R1 con suggerimento Cerca prima', (t) => {
  policyHost(t);
  const r = repo(t);
  write(r.root, SEARCH, 'process.exit(0);\n');
  assert.throws(() => validate(delegate(r).event, r.root), { message: R1 + CERCA });
});
test('T3 RIUSO vuoto: R1', (t) => {
  policyHost(t);
  const r = repo(t);
  assert.throws(() => validate(delegate(r, 'RIUSO:').event, r.root), { message: R1 + CITA });
});
test('T4 RIUSO solo dentro un blocco di codice: R1 anche da hookOutput', (t) => {
  policyHost(t);
  const r = repo(t);
  const out = hookOutput(JSON.stringify({ ...delegate(r, '```\nRIUSO: src/a.js#parseArgs\n```').event, cwd: r.root }), { ...process.env, CLAUDE_PROJECT_DIR: r.root });
  assert.ok(out && out.hookSpecificOutput && JSON.stringify(out).includes('Una delega di scrittura richiede RIUSO'));
});
test('T5 sola lettura senza RIUSO: ammessa, checkReuse restituisce null', (t) => {
  const r = repo(t);
  assert.doesNotThrow(() => validate(reading(), r.root));
  assert.equal(checkReuse({}, false, r.root), null);
});
test('T6 due righe RIUSO: duplicato', (t) => {
  policyHost(t);
  const r = repo(t);
  assert.throws(() => validate(delegate(r, 'RIUSO: src/a.js\nRIUSO: tools/x.py').event, r.root), { message: 'Metadato duplicato: RIUSO' });
});
test('T21 registrazione di T18 in reuse.json accanto al piano', (t) => {
  policyHost(t);
  const r = repo(t);
  const d = delegate(r, 'RIUSO: src/a.js#parseArgs');
  validate(d.event, r.root);
  const file = path.join(r.state, d.id, 'reuse.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { scelta: 'riuso', componenti: ['src/a.js#parseArgs'] });
  assert.ok(fs.existsSync(path.join(r.state, d.id, 'plan.json')));
});
test('T21 registrazione di nessuno con motivo', (t) => {
  policyHost(t);
  const r = repo(t);
  const d = delegate(r, 'RIUSO: nessuno: nessuna funzione nuova');
  validate(d.event, r.root);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(r.state, d.id, 'reuse.json'), 'utf8')), { scelta: 'nessuno', motivo: 'nessuna funzione nuova' });
});
test('T22 reuse-search.cjs non viene mai avviato dall\'hook', (t) => {
  policyHost(t);
  const r = repo(t);
  const marker = path.join(r.root, 'marcatore.txt');
  write(r.root, SEARCH, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'avviato');\n`);
  assert.throws(() => validate(delegate(r).event, r.root), { message: R1 + CERCA });
  validate(delegate(r, 'RIUSO: src/a.js#parseArgs').event, r.root);
  assert.equal(fs.existsSync(marker), false);
});

// ---------------------------------------------------------------- tabelle R1-R8
const denied = [
  ['T3 R1 valore vuoto', '', R1 + CITA],
  ['T7 R3 nessuno senza motivo', 'nessuno', R3],
  ['T8 R3 motivo breve', 'nessuno: troppo breve', R3],
  ['R3 motivo di 2 parole', 'nessuno: due parole', R3],
  ['R3 due punti senza motivo', 'nessuno:', R3],
  ['T10 R4 simbolo vuoto', 'src/a.js#', R4('src/a.js#')],
  ['T11 R4 percorso vuoto', '#parseArgs', R4('#parseArgs')],
  ['R4 componente vuoto', 'src/a.js,,tools/x.py', R4('')],
  ['R4 simbolo con cifra iniziale', 'src/a.js#1x', R4('src/a.js#1x')],
  ['R4 doppio cancelletto', 'src/a.js#a#b', R4('src/a.js#a#b')],
  ['R4 spazio nel percorso', 'src/a b.js', R4('src/a b.js')],
  ['T12 R5 quattro componenti', 'src/a.js, tools/x.py, src/d.js, src/a.js#parseArgs', R5],
  ['T14 R6 percorso che esce', '../fuori.js', 'RIUSO fuori dal progetto: ../fuori.js.'],
  ['T15 R6 percorso assoluto', '/etc/hosts', 'RIUSO fuori dal progetto: /etc/hosts.'],
  ['R6 unità Windows', 'C:\\x', 'RIUSO fuori dal progetto: C:\\x.'],
  ['R6 radice Windows', '\\x', 'RIUSO fuori dal progetto: \\x.'],
  ['R6 unità con barra', 'C:/x', 'RIUSO fuori dal progetto: C:/x.'],
  ['R6 esce e rientra', '../__ROOT__/src/a.js', 'RIUSO fuori dal progetto: ../__ROOT__/src/a.js.'],
  ['R6 esce dopo una cartella', 'src/../../x.js', 'RIUSO fuori dal progetto: src/../../x.js.'],
  ['T16 R7 file inesistente', 'src/manca.js', 'RIUSO indica un file inesistente: src/manca.js.'],
  ['R7 cartella', 'src', 'RIUSO indica un file inesistente: src.'],
  ['T17 R8 simbolo prefisso di una parola', 'src/a.js#parse', 'RIUSO: simbolo parse non trovato in src/a.js.'],
  ['R8 simbolo suffisso di una parola', 'src/a.js#Args', 'RIUSO: simbolo Args non trovato in src/a.js.'],
  ['R8 simbolo con punto non è jolly', 'src/d.js#module_exports.run', 'RIUSO: simbolo module_exports.run non trovato in src/d.js.'],
  ['R8 simbolo dopo il dollaro', 'src/d.js#x', 'RIUSO: simbolo x non trovato in src/d.js.'],
  ['R8 secondo componente', 'src/a.js, tools/x.py#manca', 'RIUSO: simbolo manca non trovato in tools/x.py.'],
];
for (const [title, value, message] of denied) {
  test('negati: ' + title, (t) => {
    const root = tree(t);
    const v = value.replaceAll('__ROOT__', path.basename(root));
    assert.throws(() => checkReuse({ RIUSO: v }, true, root), { message: message.replaceAll('__ROOT__', path.basename(root)) });
  });
}
const allowed = [
  ['T9 NESSUNO maiuscolo', 'NESSUNO: nessuna funzione nuova', { scelta: 'nessuno', motivo: 'nessuna funzione nuova' }],
  ['nessuno con motivo di 3 parole', 'nessuno: una due tre', { scelta: 'nessuno', motivo: 'una due tre' }],
  ['nessuno senza due punti', '  nessuno  codice del tutto nuovo  ', { scelta: 'nessuno', motivo: 'codice del tutto nuovo' }],
  ['T13 tre componenti', 'src/a.js, tools/x.py#load , src/d.js', { scelta: 'riuso', componenti: ['src/a.js', 'tools/x.py#load', 'src/d.js'] }],
  ['T18 percorso e simbolo', 'src/a.js#parseArgs', { scelta: 'riuso', componenti: ['src/a.js#parseArgs'] }],
  ['T19 solo percorso', 'src/a.js', { scelta: 'riuso', componenti: ['src/a.js'] }],
  ['T20 file python', 'tools/x.py#load', { scelta: 'riuso', componenti: ['tools/x.py#load'] }],
  ['simbolo con dollaro', 'src/d.js#$x', { scelta: 'riuso', componenti: ['src/d.js#$x'] }],
  ['simbolo con punto', 'src/d.js#module.exports.run', { scelta: 'riuso', componenti: ['src/d.js#module.exports.run'] }],
  ['percorso che esce e rientra nella radice', 'src/../src/a.js#parseArgs', { scelta: 'riuso', componenti: ['src/../src/a.js#parseArgs'] }],
];
for (const [title, value, expected] of allowed) {
  test('ammessi: ' + title, (t) => {
    assert.deepEqual(checkReuse({ RIUSO: value }, true, tree(t)), expected);
  });
}

// ---------------------------------------------------------------- funzioni singole
test('inputMetadata riconosce RIUSO, duplicato e blocchi di codice', () => {
  assert.deepEqual(inputMetadata('RIUSO: src/a.js#x'), { RIUSO: 'src/a.js#x' });
  assert.throws(() => inputMetadata('RIUSO: a\nRIUSO: b'), { message: 'Metadato duplicato: RIUSO' });
  assert.deepEqual(inputMetadata('```\nRIUSO: a\n```\nRIUSO: b'), { RIUSO: 'b' });
});
test('reuseHint segue la presenza dello strumento', (t) => {
  const root = temporary(t);
  assert.equal(reuseHint(root), CITA);
  write(root, SEARCH, '');
  assert.equal(reuseHint(root), CERCA);
});
test('parseReuseRef separa percorso e simbolo', () => {
  assert.deepEqual(parseReuseRef('src/a.js#parseArgs'), { file: 'src/a.js', symbol: 'parseArgs' });
  assert.deepEqual(parseReuseRef('src/a.js'), { file: 'src/a.js', symbol: null });
  assert.deepEqual(parseReuseRef('a#$x.y_1'), { file: 'a', symbol: '$x.y_1' });
  assert.equal(parseReuseRef('a#b c'), null);
});
test('parseReuse: due parole di motivo rifiutate, tre accettate, scelta riuso', () => {
  assert.throws(() => parseReuse('nessuno: a b'), { message: R3 });
  assert.deepEqual(parseReuse('Nessuno a b c'), { scelta: 'nessuno', motivo: 'a b c' });
  assert.deepEqual(parseReuse('src/a.js#x'), { scelta: 'riuso', refs: [{ file: 'src/a.js', symbol: 'x' }] });
  assert.deepEqual(parseReuse('nessuno.js'), { scelta: 'riuso', refs: [{ file: 'nessuno.js', symbol: null }] });
});
test('insideRoot: confini del percorso', () => {
  assert.equal(insideRoot('/r', 'a/../b.js'), true);
  assert.equal(insideRoot('/r', 'a/b.js'), true);
  assert.equal(insideRoot('/r', '..x/b.js'), true);
  for (const bad of ['..', '../b.js', 'a/../../b.js', '/b.js', 'C:\\x', '\\x', 'C:/x', '', '.', 'a/..']) assert.equal(insideRoot('/r', bad), false, bad);
});
test('checkReuseRef usa la lettura iniettata', () => {
  const read = (file) => { assert.ok(file.endsWith(path.join('src', 'z.js'))); return 'let foo_bar = 1; foo()'; };
  assert.doesNotThrow(() => checkReuseRef({ file: 'src/z.js', symbol: 'foo' }, '/r', read));
  assert.throws(() => checkReuseRef({ file: 'src/z.js', symbol: 'foo_ba' }, '/r', read), { message: 'RIUSO: simbolo foo_ba non trovato in src/z.js.' });
  assert.doesNotThrow(() => checkReuseRef({ file: 'src/z.js', symbol: null }, '/r', read));
  assert.throws(() => checkReuseRef({ file: 'src/z.js', symbol: null }, '/r', () => { throw Error('x'); }), { message: 'RIUSO indica un file inesistente: src/z.js.' });
});
test('checkReuse: sola lettura non legge nulla', () => {
  assert.equal(checkReuse({ RIUSO: 'src/manca.js' }, false, '/r', () => { throw Error('non va letto'); }), null);
});

// ---------------------------------------------------------------- recordReuse
test('recordReuse fuori da Git, senza reviewId o con riuso nullo non lancia', (t) => {
  const root = temporary(t);
  const riuso = { scelta: 'nessuno', motivo: 'una due tre' };
  assert.doesNotThrow(() => recordReuse(root, 'abc', riuso));
  assert.doesNotThrow(() => recordReuse(root, undefined, riuso));
  assert.doesNotThrow(() => recordReuse(root, '../x', riuso));
  assert.doesNotThrow(() => recordReuse(root, 'abc', null));
  assert.doesNotThrow(() => recordReuse(path.join(root, 'manca'), 'abc', riuso));
  assert.deepEqual(fs.readdirSync(root), []);
});
test('recordReuse in Git crea la cartella e scrive reuse.json', (t) => {
  const r = repo(t);
  const id = crypto.randomUUID();
  recordReuse(r.root, id, { scelta: 'riuso', componenti: ['src/a.js'] });
  assert.equal(fs.readFileSync(path.join(r.state, id, 'reuse.json'), 'utf8'), '{"scelta":"riuso","componenti":["src/a.js"]}');
  recordReuse(r.root, id, null);
  recordReuse(r.root, '', { scelta: 'riuso', componenti: [] });
  assert.deepEqual(fs.readdirSync(path.join(r.state, id)), ['reuse.json']);
});

test('recordReuse in Git: riuso nullo non crea nulla', (t) => {
  const r = repo(t);
  const id = crypto.randomUUID();
  recordReuse(r.root, id, null);
  assert.equal(fs.existsSync(path.join(r.state, id)), false);
  assert.equal(fs.existsSync(path.join(r.state, id, 'reuse.json')), false);
});
test('recordReuse in Git: reviewId non valido o assente non scrive nulla', (t) => {
  const r = repo(t);
  const riuso = { scelta: 'riuso', componenti: ['src/a.js'] };
  const before = fs.existsSync(r.state) ? fs.readdirSync(r.state).sort() : [];
  const parent = path.dirname(r.state);
  const parentBefore = fs.readdirSync(parent).sort();
  for (const bad of ['../x', 'a/b', undefined, '']) recordReuse(r.root, bad, riuso);
  assert.deepEqual(fs.existsSync(r.state) ? fs.readdirSync(r.state).sort() : [], before);
  assert.deepEqual(fs.readdirSync(parent).sort(), parentBefore);
  assert.equal(fs.existsSync(path.join(r.state, 'a')), false);
  assert.equal(fs.existsSync(path.join(parent, 'x')), false);
});
test('parseReuseRef senza simbolo dà symbol null esatto', () => {
  assert.strictEqual(parseReuseRef('src/a.js').symbol, null);
});

test('guard reale rifiuta la delega scrivibile prima della registrazione RIUSO', t => {
  const r = repo(t), d = delegate(r, 'RIUSO: src/a.js#parseArgs');
  assert.throws(() => validate(d.event, r.root), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  assert.equal(fs.existsSync(path.join(r.state, d.id, 'reuse.json')), false);
});
