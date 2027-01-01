'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { computeCriteria, redFreshness, contentTree } = require('../.claude/routing/criteria-proof.cjs');

const T = 'tests/a.test.cjs#x';
const spec = expect => ({ criteria: [{ id: 'C1', tests: [T], expect }] });
const fresh = { check: true, red: true };
const green = { passed: true };
const red = kind => ({ results: [{ testId: T, kind, ran: 1 }] });
const statusOf = (expect, check, redReceipt, freshness) => computeCriteria(spec(expect), check, redReceipt, null, freshness).criteria[0].status;

const TABLE = [
  ['red-green', green, red('assertion'), fresh, 'soddisfatto'],
  ['red-green', green, red('load-attributed'), fresh, 'soddisfatto'],
  ['red-green', green, red('pass'), fresh, 'non soddisfatto: test già verde alla baseline'],
  ['red-green', green, red('load-env'), fresh, 'non verificato: rosso non attribuibile'],
  ['red-green', green, red('other'), fresh, 'non verificato: rosso non attribuibile'],
  ['green-green', green, red('pass'), fresh, 'soddisfatto'],
  ['green-green', green, red('assertion'), fresh, 'non soddisfatto: test non verde alla baseline (non è un refactoring)'],
  ['green-green', green, { results: [{ testId: T, kind: 'pass', ran: 0 }] }, fresh, 'non soddisfatto: test non verde alla baseline (non è un refactoring)'],
  ['green', green, null, fresh, 'soddisfatto-solo-verde'],
  ['green', green, null, { check: true, red: false }, 'soddisfatto-solo-verde'],
  ['red-green', green, red('assertion'), { check: false, red: true }, 'non verificato'],
  ['green', green, null, { check: false, red: true }, 'non verificato'],
  ['red-green', { passed: false }, red('assertion'), fresh, 'non verificato'],
  ['red-green', green, null, fresh, 'non verificato'],
  ['green-green', green, null, fresh, 'non verificato'],
  ['red-green', green, red('assertion'), { check: true, red: false }, 'non verificato'],
  ['green-green', green, red('pass'), { check: true, red: false }, 'non verificato'],
  ['red-green', green, { results: [] }, fresh, 'non verificato'],
  ['green-green', green, { results: [] }, fresh, 'non verificato'],
];
for (const [index, [expect, check, redReceipt, freshness, want]] of TABLE.entries()) {
  test('stato ' + (index + 1) + ': ' + expect + ' ' + want, () => {
    assert.equal(statusOf(expect, check, redReceipt, freshness), want);
  });
}

test('check mancante o freschezza assente: non verificato', () => {
  assert.equal(statusOf('green', null, null, fresh), 'non verificato');
  assert.equal(statusOf('green', green, null, undefined), 'non verificato');
});

test('con più test vale il primo non soddisfatto', () => {
  const s = { criteria: [{ id: 'C1', expect: 'red-green', tests: [T, 'b#y'] }] };
  const r = { results: [{ testId: T, kind: 'assertion' }, { testId: 'b#y', kind: 'pass' }] };
  assert.equal(computeCriteria(s, green, r, null, fresh).criteria[0].status, 'non soddisfatto: test già verde alla baseline');
  const r2 = { results: [{ testId: T, kind: 'pass' }, { testId: 'b#y', kind: 'load-env' }] };
  assert.equal(computeCriteria(s, green, r2, null, fresh).criteria[0].status, 'non soddisfatto: test già verde alla baseline');
  const r3 = { results: [{ testId: T, kind: 'assertion' }] };
  assert.equal(computeCriteria(s, green, r3, null, fresh).criteria[0].status, 'non verificato');
});

test('review: blocked, proven-pending-coordinator-review, null', () => {
  const ok = computeCriteria(spec('red-green'), green, red('assertion'), null, fresh);
  assert.equal(ok.review, 'proven-pending-coordinator-review');
  assert.equal(computeCriteria(spec('green'), green, null, null, fresh).review, 'proven-pending-coordinator-review');
  assert.equal(computeCriteria(spec('red-green'), green, red('pass'), null, fresh).review, 'blocked');
  assert.equal(computeCriteria(spec('red-green'), green, null, null, fresh).review, 'blocked');
  assert.equal(computeCriteria({ criteria: [{ id: 'U', untestable: 'x' }] }, green, null, null, fresh).review, null);
  assert.equal(computeCriteria({}, green, null, null, fresh).review, null);
});

test('untestable: non provabile con reason e non conta nella review', () => {
  const s = { criteria: [{ id: 'U', untestable: 'visuale' }, { id: 'C1', tests: [T], expect: 'green' }] };
  const out = computeCriteria(s, green, null, { U: 'fatto' }, fresh);
  assert.deepEqual(out.criteria[0], { id: 'U', status: 'non provabile', workerClaim: 'fatto', reason: 'visuale' });
  assert.equal(out.criteria[1].reason, undefined);
  assert.equal(out.review, 'proven-pending-coordinator-review');
});

test('criteri senza tests e senza untestable (vecchio stile) non compaiono', () => {
  const s = { criteria: [{ id: 'OLD' }, { id: 'C1', tests: [T], expect: 'green' }] };
  const out = computeCriteria(s, green, null, { OLD: 'ok' }, fresh);
  assert.deepEqual(out.criteria.map(c => c.id), ['C1']);
});

test('workerClaim: testo del handoff, null se assente o non stringa, non cambia lo stato', () => {
  const claim = h => computeCriteria(spec('red-green'), green, red('pass'), h, fresh).criteria[0];
  assert.equal(claim({ C1: 'soddisfatto' }).workerClaim, 'soddisfatto');
  assert.equal(claim({ C1: 'soddisfatto' }).status, 'non soddisfatto: test già verde alla baseline');
  assert.equal(claim({}).workerClaim, null);
  assert.equal(claim(null).workerClaim, null);
  assert.equal(claim({ C1: 5 }).workerClaim, null);
});

const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function receiptFor(root, s, entry) {
  const cmd = sha(JSON.stringify([entry.runner, entry.file, entry.selector || '', entry.task || '']));
  const key = sha(JSON.stringify([entry.runner, entry.file + '#' + entry.selector, cmd, sha(fs.readFileSync(path.join(root, entry.file)))]));
  return { baseline: s.baseline, testDigest: contentTree(root, [entry.file]), results: [{ key }] };
}

test('redFreshness legge i test da sourceRoot, non da repo.root', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'outcome-'));
  try {
    const repoRoot = path.join(base, 'repo');
    const other = path.join(base, 'cand');
    for (const [dir, body] of [[repoRoot, 'one'], [other, 'two']]) {
      fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'tests', 'a.test.cjs'), body);
    }
    const entry = { runner: 'node', file: 'tests/a.test.cjs', selector: 'x' };
    const s = { baseline: 'abc', files: [], tests: [entry], criteria: [{ id: 'C1', tests: ['tests/a.test.cjs#x'], expect: 'red-green' }] };
    const repo = { root: repoRoot };
    const fromOther = receiptFor(other, s, entry);
    const fromRepo = receiptFor(repoRoot, s, entry);
    assert.equal(redFreshness(repo, s, fromRepo, contentTree), true);
    assert.equal(redFreshness(repo, s, fromOther, contentTree), false);
    assert.equal(redFreshness(repo, s, fromOther, contentTree, other), true);
    assert.equal(redFreshness(repo, s, fromRepo, contentTree, other), false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

// Esito calcolato agganciato a handoff, review e check isolato (giri veri con node)
const { SRC, gitRepo, tempDir, put } = require('./helpers/formal-lab.cjs');
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));
const state = require(path.join(SRC, '.claude', 'routing', 'state.cjs'));
const telemetry = require(path.join(SRC, '.claude', 'routing', 'telemetry.cjs'));
const { moduleDigest } = require(path.join(SRC, '.claude', 'routing', 'isolation-guard.cjs'));

const PROFILE = 'implementazione-haiku';
const SUITE = (expected, mod = '../src/v.cjs') => "const test = require('node:test');\nconst assert = require('node:assert/strict');\nconst m = require('" + mod + "');\ntest('somma', () => { assert.equal(m.v(), " + expected + '); });\n';
const ALWAYS = "const test = require('node:test');\nconst assert = require('node:assert/strict');\ntest('somma', () => { assert.ok(true); });\n";
const V_TEST = [{ file: 'tests/v.test.cjs', selector: 'somma' }];
const linked = expect => ({ id: 'C1', description: 'v', tests: ['tests/v.test.cjs#somma'], expect });
const stateOf = root => path.join(root, '.git', 'claude-routing-work');
const LOCAL = '.claude/settings.local.json';
const ENV_KEYS = ['CARONTE_ISOLATION', 'CARONTE_ISOLATION_BACKEND', 'CARONTE_ISOLATION_WORK', 'CARONTE_ISOLATION_MODULE', 'CARONTE_ISOLATION_MODULE_SHA256'];

function realPlan(t, { criteria, initial = {}, files = ['src/v.cjs'], isolated = false }) {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const root = gitRepo(t, { 'a.txt': 'a', [LOCAL]: JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }), ...initial });
  telemetry.initialize(root);
  if (isolated) isolationEnv(t);
  const tests = V_TEST.map(item => ({ runner: 'node', because: 'prova', ...item }));
  const plan = delivery.plan(root, { profile: PROFILE, files, tests, criteria });
  delivery.authorize(root, plan.id, { session_id: 'sess', tool_use_id: 'tu-1', tool_input: { subagent_type: PROFILE, prompt: 'p' } });
  state.bind(stateOf(root), state.readGrant(stateOf(root)), 'worker');
  return { root, id: plan.id, plan, dir: path.join(stateOf(root), plan.id) };
}
function isolationEnv(t) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  Object.assign(process.env, { CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_WORK: tempDir(t),
    CARONTE_ISOLATION_MODULE: path.join(SRC, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(SRC) });
  t.after(() => {
    for (const key of ENV_KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  });
}
const claim = (id, text = 'fatto') => ({ id, outcome: 'soddisfatto', evidence: text, openConstraint: null });
const writeWork = (p, src, suite) => { put(p.root, 'src/v.cjs', src); put(p.root, 'tests/v.test.cjs', suite); };

test('handoff: i criteri legati si possono omettere, quelli obbligatori no', t => {
  const p = realPlan(t, { criteria: [linked('green'), { id: 'C2', description: 'altro' }] });
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [] }), /coprire tutti i criteri, senza duplicati/);
  assert.equal(delivery.handoff(p.root, p.id, { criteria: [claim('C2')] }).criteria.length, 1);
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [claim('C2'), claim('C2')] }), /sconosciuto o duplicato: C2/);
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [claim('C2'), claim('C9')] }), /sconosciuto o duplicato: C9/);
  assert.equal(delivery.handoff(p.root, p.id, { criteria: [claim('C1', 'ho fatto'), claim('C2')] }).criteria.length, 2);
});

test('piano senza criteri legati: handoff e review come prima', t => {
  const p = realPlan(t, { criteria: [{ id: 'C1', description: 'a' }, { id: 'C2', description: 'b' }] });
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [claim('C1')] }), /coprire tutti i criteri, senza duplicati/);
  assert.equal(delivery.review(p.root, p.id).acceptance, 'blocked');
  delivery.handoff(p.root, p.id, { criteria: [claim('C1'), claim('C2')] });
  const result = delivery.review(p.root, p.id);
  assert.equal(result.acceptance, 'worker-reported-met-pending-coordinator-review');
  assert.deepEqual(result.criteria.map(item => [item.id, item.status, item.evidence]), [['C1', undefined, 'fatto'], ['C2', undefined, 'fatto']]);
});

test('piano misto: il criterio legato è calcolato, l altro resta del worker', t => {
  const p = realPlan(t, { criteria: [linked('green'), { id: 'C2', description: 'altro' }], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.root, 'tests/v.test.cjs', SUITE(2));
  delivery.handoff(p.root, p.id, { criteria: [claim('C2', 'prova mia')] });
  assert.equal(delivery.check(p.root, p.id).ok, true);
  const result = delivery.review(p.root, p.id);
  assert.deepEqual(result.criteria.map(item => [item.id, item.outcome, item.evidence, item.status]),
    [['C1', 'soddisfatto', 'calcolato da Caronte', 'soddisfatto-solo-verde'], ['C2', 'soddisfatto', 'prova mia', undefined]]);
  assert.equal(result.acceptance, 'worker-reported-met-pending-coordinator-review');
});

test('giro vero red-green: proven-pending-coordinator-review', t => {
  const p = realPlan(t, { criteria: [linked('red-green')] });
  writeWork(p, 'exports.v = () => 2;\n', SUITE(2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  const result = delivery.review(p.root, p.id);
  assert.equal(result.acceptance, 'proven-pending-coordinator-review');
  assert.deepEqual([result.criteria[0].status, result.criteria[0].outcome, result.criteria[0].openConstraint], ['soddisfatto', 'soddisfatto', null]);
});

test('test sostituito da assert.ok(true) e nuovo check: già verde alla baseline, blocked', t => {
  const p = realPlan(t, { criteria: [linked('red-green')], initial: { 'src/v.cjs': 'exports.v = () => 1;\n' } });
  writeWork(p, 'exports.v = () => 2;\n', SUITE(2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  assert.ok(['assertion', 'load-attributed'].includes(JSON.parse(fs.readFileSync(p.dir + '/red.json', 'utf8')).results[0].kind));
  put(p.root, 'tests/v.test.cjs', ALWAYS);
  assert.equal(delivery.check(p.root, p.id).ok, true);
  const result = delivery.review(p.root, p.id);
  assert.equal(result.acceptance, 'blocked');
  assert.deepEqual([result.criteria[0].status, result.criteria[0].outcome], ['non soddisfatto: test già verde alla baseline', 'non soddisfatto']);
});

test('test cambiato senza nuovo check: non verificato', t => {
  const p = realPlan(t, { criteria: [linked('red-green')] });
  writeWork(p, 'exports.v = () => 2;\n', SUITE(2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  put(p.root, 'tests/v.test.cjs', ALWAYS);
  const result = delivery.review(p.root, p.id);
  assert.deepEqual([result.criteria[0].status, result.criteria[0].outcome, result.acceptance], ['non verificato', 'non verificato', 'blocked']);
});

test('percorso isolato: red-green soddisfatto e redDigest nel legame', t => {
  const p = realPlan(t, { criteria: [linked('red-green')], isolated: true, files: ['src/v.cjs', 'tests/v.test.cjs'] });
  put(p.plan.candidateDir, 'src/v.cjs', 'exports.v = () => 2;\n');
  put(p.plan.candidateDir, 'tests/v.test.cjs', SUITE(2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  const redFile = path.join(p.dir, 'red.json');
  assert.equal(fs.existsSync(redFile), true);
  const result = delivery.review(p.root, p.id);
  assert.equal(result.criteria[0].status, 'soddisfatto');
  assert.equal(result.acceptance, 'proven-pending-coordinator-review');
  assert.equal(result.binding.redDigest, sha(fs.readFileSync(redFile)));
});

// Validazioni di plan e handoff, guidate da tabelle (messaggi esatti)
const OK_TEST = { runner: 'node', because: 'prova', file: 'tests/v.test.cjs', selector: 'somma' };
const baseSpec = (extra = {}) => ({ profile: PROFILE, files: ['src/v.cjs'], tests: [OK_TEST], ...extra });
const crit = (id = 'C1', description = 'a') => ({ id, description });
const BAD_PROFILE = 'Profilo di scrittura mancante.';
const BAD_SHAPE = 'Indica i file scrivibili e il piano dei test.';
const BAD_REASON = 'Indica un motivo se la modifica non ha test applicativi pertinenti.';
const BAD_INPUTS = 'inputs deve essere un array di file.';
const BAD_CRITERIA = 'criteria deve contenere ID univoci e descrizioni non vuote.';
const PLAN_REJECTIONS = [
  ['profilo mancante', baseSpec({ profile: undefined }), BAD_PROFILE],
  ['profilo non stringa', baseSpec({ profile: 7 }), BAD_PROFILE],
  ['profilo con caratteri non ammessi', baseSpec({ profile: 'a b/c' }), BAD_PROFILE],
  ['profilo di sola lettura', baseSpec({ profile: 'ricerca-haiku' }), BAD_PROFILE],
  ['files non array', baseSpec({ files: 'src/v.cjs' }), BAD_SHAPE],
  ['files vuoto', baseSpec({ files: [] }), BAD_SHAPE],
  ['tests non array', baseSpec({ tests: 'x' }), BAD_SHAPE],
  ['nessun test e nessun motivo', baseSpec({ tests: [] }), BAD_REASON],
  ['nessun test e motivo vuoto', baseSpec({ tests: [], noTestsReason: '  ' }), BAD_REASON],
  ['nessun test e motivo non stringa', baseSpec({ tests: [], noTestsReason: 5 }), BAD_REASON],
  ['inputs non array', baseSpec({ inputs: 'a.txt' }), BAD_INPUTS],
  ['criteria non array', baseSpec({ criteria: 'C1' }), BAD_CRITERIA],
  ['criteria con elemento null', baseSpec({ criteria: [null] }), BAD_CRITERIA],
  ['criterio con id non stringa', baseSpec({ criteria: [crit(1)] }), BAD_CRITERIA],
  ['criterio con id vuoto', baseSpec({ criteria: [crit('')] }), BAD_CRITERIA],
  ['criterio con id di 81 caratteri', baseSpec({ criteria: [crit('a'.repeat(81))] }), BAD_CRITERIA],
  ['criterio con descrizione vuota', baseSpec({ criteria: [crit('C1', ' ')] }), BAD_CRITERIA],
  ['criterio con descrizione non stringa', baseSpec({ criteria: [crit('C1', 3)] }), BAD_CRITERIA],
  ['criteri con id doppi', baseSpec({ criteria: [crit('C1'), crit('C1', 'b')] }), BAD_CRITERIA],
];
for (const [name, spec, message] of PLAN_REJECTIONS) {
  test('plan rifiuta: ' + name, t => {
    const root = gitRepo(t, { 'a.txt': 'a' });
    assert.throws(() => delivery.plan(root, spec), err => err.message === message);
  });
}
test('plan rifiuta: piano assente', t => {
  const root = gitRepo(t, { 'a.txt': 'a' });
  assert.throws(() => delivery.plan(root, undefined), err => err.message === BAD_PROFILE);
});

const PLAN_ACCEPTED = [
  ['id di 80 caratteri', baseSpec({ criteria: [crit('a'.repeat(80))] })],
  ['nessun test con motivo', baseSpec({ tests: [], noTestsReason: 'solo documentazione' })],
  ['inputs array', baseSpec({ inputs: ['a.txt'] })],
  ['criteria assente', baseSpec()],
];
for (const [name, spec] of PLAN_ACCEPTED) {
  test('plan ammette: ' + name, t => {
    const root = gitRepo(t, { 'a.txt': 'a', [LOCAL]: JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }) });
    telemetry.initialize(root);
    const result = delivery.plan(root, spec);
    assert.match(result.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(result.files, ['src/v.cjs']);
  });
}

const HANDOFF_REJECTIONS = [
  ['report null', null, /Il resoconto deve contenere l’esito di ogni criterio\./],
  ['criteria non array', { criteria: 'C1' }, /Il resoconto deve contenere l’esito di ogni criterio\./],
  ['id sconosciuto', { criteria: [claim('C2'), claim('C9')] }, /^Error: Criterio sconosciuto o duplicato: C9$/],
  ['id doppio', { criteria: [claim('C2'), claim('C2')] }, /^Error: Criterio sconosciuto o duplicato: C2$/],
  ['elemento null', { criteria: [claim('C2'), null] },/^Error: Criterio sconosciuto o duplicato: undefined$/],
  ['outcome non ammesso', { criteria: [{ ...claim('C2'), outcome: 'forse' }] }, /^Error: Ogni criterio richiede outcome, prova e vincolo aperto \(testo o null\): C2$/],
  ['evidence vuota', { criteria: [claim('C2', '  ')] }, /^Error: Ogni criterio richiede outcome, prova e vincolo aperto \(testo o null\): C2$/],
  ['evidence non stringa', { criteria: [claim('C2', 4)] }, /^Error: Ogni criterio richiede outcome, prova e vincolo aperto \(testo o null\): C2$/],
  ['openConstraint stringa vuota', { criteria: [{ ...claim('C2'), openConstraint: ' ' }] }, /^Error: Ogni criterio richiede outcome, prova e vincolo aperto \(testo o null\): C2$/],
  ['openConstraint numero', { criteria: [{ ...claim('C2'), openConstraint: 3 }] }, /^Error: Ogni criterio richiede outcome, prova e vincolo aperto \(testo o null\): C2$/],
];
for (const [name, report, pattern] of HANDOFF_REJECTIONS) {
  test('handoff rifiuta: ' + name, t => {
    const p = realPlan(t, { criteria: [linked('green'), crit('C2')] });
    assert.throws(() => delivery.handoff(p.root, p.id, report), err => pattern.test(String(err)) || pattern.test(err.message));
  });
}
test('handoff rifiuta: copertura incompleta dei criteri obbligatori', t => {
  const p = realPlan(t, { criteria: [crit('C1'), crit('C2')] });
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [claim('C1')] }), /Il resoconto deve coprire tutti i criteri, senza duplicati\./);
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [claim('C1'), claim('C1')] }), /^Error: Criterio sconosciuto o duplicato: C1$/);
});
test('handoff rifiuta: piano senza criteri', t => {
  const p = realPlan(t, {});
  assert.throws(() => delivery.handoff(p.root, p.id, { criteria: [] }), err => err.message === 'Il piano non dichiara criteri di accettazione.');
});

const HANDOFF_ACCEPTED = [
  ['openConstraint null', { openConstraint: null }, null, 'fatto'],
  ['openConstraint undefined diventa null', { openConstraint: undefined }, null, 'fatto'],
  ['openConstraint con testo', { openConstraint: 'resta da fare' }, 'resta da fare', 'fatto'],
  ['evidence con spazi tagliata', { evidence: '  prova  ' }, null, 'prova'],
];
for (const [name, patch, constraint, evidence] of HANDOFF_ACCEPTED) {
  test('handoff ammette: ' + name, t => {
    const p = realPlan(t, { criteria: [crit('C1', 'descr')] });
    const result = delivery.handoff(p.root, p.id, { criteria: [{ ...claim('C1'), ...patch }] });
    assert.deepEqual(result.criteria, [{ id: 'C1', description: 'descr', outcome: 'soddisfatto', evidence, openConstraint: constraint }]);
  });
}

// check, checkIsolated e review: campi salvati, eventi di telemetria, nextCheck
const TELEMETRY_ROWS = root => {
  const dir = path.join(root, '.git', 'caronte-telemetry');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.endsWith('.jsonl')) : [];
  return files.flatMap(name => fs.readFileSync(path.join(dir, name), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)));
};
const rowsOf = (root, type) => TELEMETRY_ROWS(root).filter(row => row.type === type);
const OPEN_TEXT = 'chiarire o verificare i criteri di accettazione aperti prima di accettare il lavoro';
const TOUCHING = "const test = require('node:test');\nconst fs = require('node:fs');\nconst path = require('node:path');\n" +
  "test('somma', () => { fs.appendFileSync(path.join(__dirname, '../src/v.cjs'), '// toccato\\n'); });\n";

test('check diretto: campi salvati, cartelle numerate da 1, evento con durata e nextCheck per i criteri aperti', t => {
  const p = realPlan(t, { criteria: [linked('green'), { id: 'C2', description: 'altro' }], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  assert.ok(p.plan.command.endsWith(' check ' + p.id));
  put(p.root, 'tests/v.test.cjs', SUITE(2));
  const done = delivery.check(p.root, p.id);
  assert.equal(done.ok, true);
  const saved = JSON.parse(fs.readFileSync(done.receipt, 'utf8'));
  assert.equal(saved.isolated, undefined);
  assert.equal(saved.simulated, undefined);
  const runDirs = fs.readdirSync(p.dir).filter(name => name.startsWith('check-'));
  assert.equal(runDirs.length, 1);
  assert.deepEqual(fs.readdirSync(path.join(p.dir, runDirs[0])), ['1.log']);
  const [row] = rowsOf(p.root, 'test');
  assert.equal(row.outcome, 'pass');
  assert.ok(row.duration_ms >= 0 && row.duration_ms < 120000);
  assert.equal(row.checks, 1);
  const open = delivery.review(p.root, p.id);
  assert.equal(open.checks, 'pass');
  assert.equal(open.nextCheck, OPEN_TEXT);
  assert.equal(rowsOf(p.root, 'review').length, 0);
});

test('review: evento solo con modifiche; nextCheck assente se i criteri sono soddisfatti', t => {
  const p = realPlan(t, { criteria: [linked('green')], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.root, 'tests/v.test.cjs', SUITE(2));
  put(p.root, 'src/v.cjs', 'exports.v = () => 2; // cambiato\n');
  assert.equal(delivery.check(p.root, p.id).ok, true);
  const result = delivery.review(p.root, p.id);
  assert.equal(result.criteria[0].status, 'soddisfatto-solo-verde');
  assert.notEqual(result.nextCheck, OPEN_TEXT);
  const [row] = rowsOf(p.root, 'review');
  assert.equal(row.outcome, 'pass');
});

test('check diretto: albero cambiato durante i test = stale', t => {
  const p = realPlan(t, { criteria: [linked('green')], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.root, 'tests/v.test.cjs', TOUCHING);
  const done = delivery.check(p.root, p.id);
  assert.equal(done.unchanged, false);
  assert.equal(done.ok, false);
  assert.equal(rowsOf(p.root, 'test')[0].outcome, 'stale');
  const result = delivery.review(p.root, p.id);
  assert.notEqual(result.checks, 'pass');
  assert.notEqual(result.nextCheck, OPEN_TEXT);
});

test('check isolato: ricevuta, attemptId, evento e esito simulato nella review', t => {
  const p = realPlan(t, { criteria: [linked('green')], isolated: true, files: ['src/v.cjs', 'tests/v.test.cjs'], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.plan.candidateDir, 'tests/v.test.cjs', SUITE(2));
  put(p.plan.candidateDir, 'src/v.cjs', 'exports.v = () => 2; // cambiato\n');
  const done = delivery.check(p.root, p.id);
  assert.equal(done.ok, true);
  assert.equal(done.isolated, true);
  assert.equal(done.unchanged, true);
  const saved = JSON.parse(fs.readFileSync(done.receipt, 'utf8'));
  assert.equal(saved.isolated, true);
  assert.match(saved.attemptId, /^chk-[0-9a-z]+$/);
  assert.equal(typeof saved.simulated, 'boolean');
  const [row] = rowsOf(p.root, 'test');
  assert.equal(row.outcome, 'pass');
  assert.ok(row.duration_ms >= 0 && row.duration_ms < 120000);
  const result = delivery.review(p.root, p.id);
  assert.equal(result.checks, 'pass');
  assert.equal(result.simulated, saved.simulated);
  assert.equal(rowsOf(p.root, 'review').length, 1);
  fs.rmSync(saved.receiptFile);
  const lost = delivery.review(p.root, p.id);
  assert.equal(lost.checks, 'fail');
  assert.equal(lost.simulated, false);
});

test('check diretto con runner finto: la ricevuta dichiara simulated', t => {
  const p = realPlan(t, { criteria: [linked('green')], initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.root, 'tests/v.test.cjs', SUITE(2));
  isolationEnv(t);
  const done = delivery.check(p.root, p.id);
  assert.equal(done.isolated, undefined);
  assert.strictEqual(JSON.parse(fs.readFileSync(done.receipt, 'utf8')).simulated, true);
});
