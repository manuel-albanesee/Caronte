'use strict';
// Prova rossa alla baseline: classifyBase, buildBase, proveRed, redFreshness e l'aggancio in delivery.check.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SRC, gitRepo, tempDir, put } = require('./helpers/formal-lab.cjs');
const proof = require(path.join(SRC, '.claude', 'routing', 'criteria-proof.cjs'));
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));
const state = require(path.join(SRC, '.claude', 'routing', 'state.cjs'));
const telemetry = require(path.join(SRC, '.claude', 'routing', 'telemetry.cjs'));

const gitIn = (root, args, env = process.env) => {
  const result = spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, env, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + result.stderr);
  return result.stdout;
};
function treeOf(root, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'red-test-index-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    gitIn(root, ['read-tree', '--empty'], env);
    const existing = files.filter(name => fs.existsSync(path.join(root, name)));
    if (existing.length) gitIn(root, ['add', '-f', '--', ...existing], env);
    return gitIn(root, ['write-tree'], env).trim();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// classifyBase
const PLAN = ['src/nuovo.cjs', 'lib/v.mjs', 'pkg/mod.py', 'tests/nuovo.test.cjs'];
const NODE = { testId: 'tests/nuovo.test.cjs#somma', runner: 'node' };
const LOAD_TAIL = "not ok 1 - tests/nuovo.test.cjs\n  ---\n  error: 'test failed'\n  ...\n1..1\n# tests 1\n# pass 0\n# fail 1\n";
const run = (exitCode, tail, ran, error) => ({ exitCode, error, tail, ran });
const NODE_CASES = [
  ['asserzione', run(1, "not ok 1 - somma\n  error: |-\n    3 !== 4\n  code: 'ERR_ASSERTION'\n1..1\n# fail 1\n", 1), ['assertion', null]],
  ['errore a runtime', run(1, "not ok 1 - somma\n  stack: |-\n    TypeError: m.x is not a function\n1..1\n# fail 1\n", 1), ['assertion', null]],
  ['rosso annidato e indentato', run(1, "    not ok 2 - somma\n", 1), ['assertion', null]],
  ['modulo del piano mancante', run(1, "# Error: Cannot find module '../src/nuovo.cjs'\n" + LOAD_TAIL, 1), ['load-attributed', 'src/nuovo.cjs']],
  ['modulo senza estensione', run(1, "# Error: Cannot find module './src/nuovo'\n" + LOAD_TAIL, 1), ['load-attributed', 'src/nuovo.cjs']],
  ['export ESM mancante', run(1, "# SyntaxError: The requested module '../lib/v.mjs' does not provide an export named 'x'\n" + LOAD_TAIL, 1), ['load-attributed', 'lib/v.mjs']],
  ['pacchetto mancante', run(1, "# Error: Cannot find module 'left-pad'\n" + LOAD_TAIL, 1), ['load-env', null]],
  ['file di test mancante non e del piano', run(1, "# Error: Cannot find module '../tests/nuovo.test.cjs'\n" + LOAD_TAIL, 1), ['load-env', null]],
  ['errore di caricamento senza modulo', run(1, LOAD_TAIL, 1), ['load-env', null]],
  ['1..0 con pass 1', run(0, '1..0\n# tests 1\n# pass 1\n# fail 0\n', 1, 'Filtro senza test corrispondenti'), ['no-match', null]],
  ['1..0 senza errore dichiarato', run(0, '1..0\n# pass 1\n', 1), ['no-match', null]],
  ['exit 0 senza test', run(0, undefined, 0), ['no-match', null]],
  ['verde', run(0, undefined, 1), ['pass', null]],
  ['timeout come codice', run(null, '', 0, 'ETIMEDOUT'), ['timeout', null]],
  ['timeout come oggetto', run(null, '', 0, Object.assign(new Error('t'), { code: 'ETIMEDOUT' })), ['timeout', null]],
];
for (const [name, input, expected] of NODE_CASES) {
  test('classifyBase node: ' + name, () => {
    const { kind, attributedTo } = proof.classifyBase(NODE, input, PLAN);
    assert.deepEqual([kind, attributedTo], expected);
  });
}
test('classifyBase node senza selettore: un test fallito e un caricamento fallito', () => {
  const file = { testId: 'tests/nuovo.test.cjs', runner: 'node' };
  assert.equal(proof.classifyBase(file, run(1, 'not ok 1 - somma\n', 1), PLAN).kind, 'assertion');
  assert.equal(proof.classifyBase(file, run(1, LOAD_TAIL, 1), PLAN).kind, 'load-env');
});
test('classifyBase node: errore di spawn senza codice noto e un errore di ambiente', () => {
  assert.equal(proof.classifyBase(NODE, run(null, '', 0, 'ENOENT'), PLAN).kind, 'load-env');
});

const PYTEST = { testId: 'tests/test_m.py#test_a', runner: 'pytest' };
const PY_CASES = [
  ['asserzione', run(1, 'E assert 1 == 2', 1), ['assertion', null]],
  ['modulo del piano mancante', run(2, "E   ModuleNotFoundError: No module named 'pkg.mod'", 1), ['load-attributed', 'pkg/mod.py']],
  ['import mancante', run(2, "E   ImportError: cannot import name 'x' from 'pkg.mod' (/t/pkg/mod.py)", 1), ['load-attributed', 'pkg/mod.py']],
  ['pacchetto mancante', run(2, "E   ModuleNotFoundError: No module named 'requests'", 1), ['load-env', null]],
  ['raccolta fallita senza modulo', run(2, 'E SyntaxError', 1), ['load-env', null]],
  ['exit 5', run(5, 'no tests ran', 1), ['no-match', null]],
  ['exit 4', run(4, 'usage', 1), ['no-match', null]],
  ['exit 3', run(3, 'internal', 1), ['load-env', null]],
  ['verde', run(0, undefined, 1), ['pass', null]],
  ['timeout', run(null, '', 0, 'ETIMEDOUT'), ['timeout', null]],
];
for (const [name, input, expected] of PY_CASES) {
  test('classifyBase pytest: ' + name, () => {
    const { kind, attributedTo } = proof.classifyBase(PYTEST, input, PLAN);
    assert.deepEqual([kind, attributedTo], expected);
  });
}

for (const runner of ['vitest', 'jest']) {
  const item = { testId: 'tests/a.test.js#x', runner };
  const withReport = (t, report, exitCode = 1) => {
    const log = path.join(tempDir(t), '1.log');
    fs.writeFileSync(log, '');
    if (report) fs.writeFileSync(log.replace(/\.log$/, '.json'), JSON.stringify(report));
    return { exitCode, error: undefined, tail: 'fail', ran: 1, log };
  };
  test('classifyBase ' + runner + ': asserzione, caricamento, ambiente, verde, no-match, timeout', t => {
    assert.equal(proof.classifyBase(item, withReport(t, { numFailedTests: 1, testResults: [] }), PLAN).kind, 'assertion');
    const load = withReport(t, { numFailedTests: 0, testResults: [{ message: "Cannot find module '../src/nuovo.cjs' from 'tests/a.test.js'" }] });
    assert.deepEqual(proof.classifyBase(item, load, PLAN), { kind: 'load-attributed', attributedTo: 'src/nuovo.cjs' });
    const vite = withReport(t, { numFailedTests: 0, testResults: [{ message: 'Failed to resolve import "left-pad" from "x"' }] });
    assert.equal(proof.classifyBase(item, vite, PLAN).kind, 'load-env');
    assert.equal(proof.classifyBase(item, withReport(t, null), PLAN).kind, 'load-env');
    assert.equal(proof.classifyBase(item, { exitCode: 0, ran: 1 }, PLAN).kind, 'pass');
    assert.equal(proof.classifyBase(item, { exitCode: 0, error: 'Filtro senza test corrispondenti', ran: 1, tail: 'x' }, PLAN).kind, 'no-match');
    assert.equal(proof.classifyBase(item, { exitCode: null, error: 'ETIMEDOUT', ran: 0 }, PLAN).kind, 'timeout');
  });
}
test('classifyBase: runner senza classificatore e un errore di ambiente', () => {
  assert.equal(proof.classifyBase({ testId: 'x', runner: 'dotnet' }, run(1, 'boom', 1), PLAN).kind, 'load-env');
});

// buildBase
const BIN_OLD = Buffer.from([0, 255, 1, 254, 0, 128]);
const BIN_NEW = Buffer.from([9, 9, 0, 255]);
function baseRepo(t) {
  const root = gitRepo(t, { 'other.txt': 'o1', 'del.txt': 'd', 'src/a.cjs': 'a1', 'gone.txt': 'g', 'ghost.txt': 'x', 'tests/t.test.cjs': 'vecchio', 'dir/n.txt': 'n' });
  fs.writeFileSync(path.join(root, 'bin.dat'), BIN_OLD);
  gitIn(root, ['add', 'bin.dat']);
  gitIn(root, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'binario']);
  put(root, 'node_modules/pkg/index.js', 'module.exports = 1;');
  fs.rmSync(path.join(root, 'ghost.txt'));
  const files = ['src/a.cjs', 'src/n.cjs', 'bin.dat', 'gone.txt', 'ghost.txt'];
  const baseline = treeOf(root, files);
  put(root, 'src/a.cjs', 'a2');
  put(root, 'src/n.cjs', 'nuovo');
  fs.writeFileSync(path.join(root, 'bin.dat'), BIN_NEW);
  fs.rmSync(path.join(root, 'gone.txt'));
  put(root, 'other.txt', 'o2');
  fs.rmSync(path.join(root, 'del.txt'));
  put(root, 'tests/t.test.cjs', 'corrente');
  return { root, files, baseline };
}
const exists = (dir, name) => fs.existsSync(path.join(dir, name));
const slurp = (dir, name) => fs.readFileSync(path.join(dir, name));

test('buildBase: file del piano alla baseline, resto corrente, test legati correnti, node_modules collegato e intatto', t => {
  const { root, files, baseline } = baseRepo(t);
  const spec = { files, baseline };
  const base = proof.buildBase({ root }, spec, [{ testId: 'tests/t.test.cjs#x' }], { git: gitIn, tmpRoot: tempDir(t) });
  const dir = base.dir;
  assert.match(path.basename(dir), /^caronte-red-/);
  assert.equal(slurp(dir, 'src/a.cjs').toString(), 'a1');
  assert.deepEqual(slurp(dir, 'bin.dat'), BIN_OLD);
  assert.equal(slurp(dir, 'gone.txt').toString(), 'g');
  assert.equal(exists(dir, 'src/n.cjs'), false);
  assert.equal(exists(dir, 'ghost.txt'), false);
  assert.equal(slurp(dir, 'other.txt').toString(), 'o2');
  assert.equal(exists(dir, 'del.txt'), false);
  assert.equal(slurp(dir, 'dir/n.txt').toString(), 'n');
  assert.equal(slurp(dir, 'tests/t.test.cjs').toString(), 'corrente');
  assert.equal(slurp(dir, 'node_modules/pkg/index.js').toString(), 'module.exports = 1;');
  base.cleanup();
  assert.equal(fs.existsSync(dir), false);
  assert.equal(slurp(root, 'node_modules/pkg/index.js').toString(), 'module.exports = 1;');
});

test('buildBase: senza node_modules non crea il collegamento e pulisce se la costruzione fallisce', t => {
  const root = gitRepo(t, { 'a.txt': 'a' });
  const tmpRoot = tempDir(t);
  const base = proof.buildBase({ root }, { files: ['a.txt'], baseline: treeOf(root, ['a.txt']) }, [], { git: gitIn, tmpRoot });
  assert.equal(exists(base.dir, 'node_modules'), false);
  base.cleanup();
  assert.throws(() => proof.buildBase({ root }, { files: ['a.txt'], baseline: 'non-un-tree' }, [], { git: gitIn, tmpRoot }));
  assert.deepEqual(fs.readdirSync(tmpRoot), []);
});

// proveRed con runTest finto
const NEW_TEST = { runner: 'node', file: 'tests/t.test.cjs', selector: 'x', because: 'p' };
const GREEN_TEST = { runner: 'node', file: 'tests/g.test.cjs', selector: 'y', because: 'p' };
const LOAD = "# Error: Cannot find module '../src/n.cjs'\nnot ok 1 - tests/t.test.cjs\n";
function redSetup(t, { criteria } = {}) {
  const repo0 = baseRepo(t);
  put(repo0.root, 'tests/g.test.cjs', 'verde');
  const stateRoot = tempDir(t);
  const id = 'plan-1';
  fs.mkdirSync(path.join(stateRoot, id));
  const spec = {
    id, files: repo0.files, baseline: repo0.baseline, tests: [NEW_TEST, GREEN_TEST],
    criteria: criteria || [{ id: 'C1', tests: ['tests/t.test.cjs#x'], expect: 'red-green' }, { id: 'C2', tests: ['tests/g.test.cjs#y'], expect: 'green' }],
  };
  const calls = [];
  const runTest = (repo, planId, item, { root, base }) => {
    calls.push({ file: item.file, root, hasNodeModules: exists(root, 'node_modules'), base });
    return { runner: item.runner, exitCode: 1, error: undefined, log: base + '.log', ran: 1, tail: LOAD };
  };
  return { repo: { root: repo0.root, state: stateRoot }, spec, calls, runTest, file: path.join(stateRoot, id, 'red.json') };
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

test('proveRed: esegue solo i test red-green o green-green, scrive red.json e riusa la prova fresca', t => {
  const s = redSetup(t);
  const deps = { runTest: s.runTest, git: gitIn, tree: treeOf };
  const first = proof.proveRed(s.repo, s.spec, deps);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].file, 'tests/t.test.cjs');
  assert.equal(s.calls[0].hasNodeModules, true);
  assert.deepEqual(read(s.file), first);
  assert.deepEqual(first.results.map(r => [r.testId, r.runner, r.kind, r.exitCode, r.ran, r.attributedTo]), [['tests/t.test.cjs#x', 'node', 'load-attributed', 1, 1, 'src/n.cjs']]);
  assert.equal(first.baseline, s.spec.baseline);
  assert.ok(first.results[0].key && first.testDigest && first.ranAt);
  assert.equal(proof.redFreshness(s.repo, s.spec, first, treeOf), true);
  assert.deepEqual(proof.proveRed(s.repo, s.spec, deps), first);
  assert.equal(s.calls.length, 1);
  assert.equal(fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('caronte-red-') && name.includes(String(process.pid))).length, 0);
});

test('proveRed: un test di soli green non scrive nulla', t => {
  const s = redSetup(t, { criteria: [{ id: 'C1', tests: ['tests/t.test.cjs#x'], expect: 'green' }] });
  assert.equal(proof.proveRed(s.repo, s.spec, { runTest: s.runTest, git: gitIn, tree: treeOf }), null);
  assert.equal(fs.existsSync(s.file), false);
  assert.equal(s.calls.length, 0);
});

test('proveRed: cambiando il file di test o la baseline la prova non e piu fresca e si riesegue', t => {
  const s = redSetup(t);
  const deps = { runTest: s.runTest, git: gitIn, tree: treeOf };
  const first = proof.proveRed(s.repo, s.spec, deps);
  put(s.repo.root, 'tests/t.test.cjs', 'cambiato');
  assert.equal(proof.redFreshness(s.repo, s.spec, first, treeOf), false);
  const second = proof.proveRed(s.repo, s.spec, deps);
  assert.equal(s.calls.length, 2);
  assert.notEqual(second.testDigest, first.testDigest);
  assert.equal(proof.redFreshness(s.repo, s.spec, second, treeOf), true);
  assert.equal(proof.redFreshness(s.repo, { ...s.spec, baseline: 'altra' }, second, treeOf), false);
  assert.equal(proof.redFreshness(s.repo, s.spec, { ...second, testDigest: 'x' }, treeOf), false);
  assert.equal(proof.redFreshness(s.repo, s.spec, null, treeOf), false);
  assert.equal(proof.redFreshness(s.repo, s.spec, { error: 'boom' }, treeOf), false);
});

test('proveRed: il budget esaurito non esegue il test e la prova non risulta fresca', t => {
  const s = redSetup(t);
  let clock = 0;
  const now = () => { clock += 1000; return clock; };
  const result = proof.proveRed(s.repo, s.spec, { runTest: s.runTest, git: gitIn, tree: treeOf, budgetMs: 500, now });
  assert.equal(s.calls.length, 0);
  assert.deepEqual(result.results.map(r => [r.kind, r.key]), [['timeout', null]]);
  assert.equal(proof.redFreshness(s.repo, s.spec, result, treeOf), false);
  const later = proof.proveRed(s.repo, s.spec, { runTest: s.runTest, git: gitIn, tree: treeOf, budgetMs: 10 ** 9, now });
  assert.equal(s.calls.length, 1);
  assert.equal(later.results[0].kind, 'load-attributed');
});

test('proveRed: il budget predefinito viene da CARONTE_RED_BUDGET_MS', t => {
  const s = redSetup(t);
  const previous = process.env.CARONTE_RED_BUDGET_MS;
  t.after(() => { if (previous === undefined) delete process.env.CARONTE_RED_BUDGET_MS; else process.env.CARONTE_RED_BUDGET_MS = previous; });
  process.env.CARONTE_RED_BUDGET_MS = '1';
  let clock = 0;
  const now = () => { clock += 5; return clock; };
  const result = proof.proveRed(s.repo, s.spec, { runTest: s.runTest, git: gitIn, tree: treeOf, now });
  assert.equal(result.results[0].kind, 'timeout');
  delete process.env.CARONTE_RED_BUDGET_MS;
  const again = proof.proveRed(s.repo, s.spec, { runTest: s.runTest, git: gitIn, tree: treeOf, now });
  assert.equal(again.results[0].kind, 'load-attributed');
});

test('proveRed: un errore si registra in red.json senza propagarsi e la copia viene rimossa', t => {
  const s = redSetup(t);
  const boom = () => { throw new Error('runner rotto'); };
  const result = proof.proveRed(s.repo, s.spec, { runTest: boom, git: gitIn, tree: treeOf });
  assert.deepEqual(result, { error: 'runner rotto' });
  assert.deepEqual(read(s.file), { error: 'runner rotto' });
  assert.equal(slurp(s.repo.root, 'node_modules/pkg/index.js').toString(), 'module.exports = 1;');
  const unwritable = { root: s.repo.root, state: path.join(s.repo.state, 'inesistente') };
  assert.match(proof.proveRed(unwritable, s.spec, { runTest: boom, git: gitIn, tree: treeOf }).error, /ENOENT/);
});

test('proveRed: il risultato in cache per chiave viene riusato anche se cambia un altro test', t => {
  const s = redSetup(t, { criteria: [{ id: 'C1', tests: ['tests/t.test.cjs#x', 'tests/g.test.cjs#y'], expect: 'green-green' }] });
  const deps = { runTest: s.runTest, git: gitIn, tree: treeOf };
  proof.proveRed(s.repo, s.spec, deps);
  assert.equal(s.calls.length, 2);
  put(s.repo.root, 'tests/g.test.cjs', 'cambiato');
  proof.proveRed(s.repo, s.spec, deps);
  assert.deepEqual(s.calls.map(c => c.file), ['tests/t.test.cjs', 'tests/g.test.cjs', 'tests/g.test.cjs']);
});

// Giro vero con node tramite delivery.check
const PROFILE = 'implementazione-haiku';
function realPlan(t, { files, tests, criteria, initial = {} }) {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const root = gitRepo(t, { 'a.txt': 'a', ...initial });
  telemetry.initialize(root);
  const plan = delivery.plan(root, { profile: PROFILE, files, tests: tests.map(item => ({ runner: 'node', because: 'prova', ...item })), criteria });
  delivery.authorize(root, plan.id, { session_id: 'sess', tool_use_id: 'tu-1', tool_input: { subagent_type: PROFILE, prompt: 'p' } });
  const stateDir = path.join(root, '.git', 'claude-routing-work');
  state.bind(stateDir, state.readGrant(stateDir), 'worker');
  return { root, id: plan.id, redFile: path.join(stateDir, plan.id, 'red.json') };
}
const SUITE = (mod, expected) => "const test = require('node:test');\nconst assert = require('node:assert/strict');\nconst m = require('" + mod + "');\ntest('somma', () => { assert.equal(m.v(), " + expected + '); });\n';
const oneCriterion = expect => [{ id: 'C1', description: 'v', tests: ['tests/v.test.cjs#somma'], expect }];
const vTest = [{ file: 'tests/v.test.cjs', selector: 'somma' }];

test('check vero: modulo nuovo, rosso attribuito al file del piano', t => {
  const p = realPlan(t, { files: ['src/v.cjs'], tests: vTest, criteria: oneCriterion('red-green') });
  put(p.root, 'src/v.cjs', 'exports.v = () => 2;\n');
  put(p.root, 'tests/v.test.cjs', SUITE('../src/v.cjs', 2));
  const result = delivery.check(p.root, p.id);
  assert.equal(result.ok, true);
  const red = read(p.redFile);
  assert.deepEqual(red.results.map(r => [r.kind, r.attributedTo, r.exitCode]), [['load-attributed', 'src/v.cjs', 1]]);
  assert.equal(proof.redFreshness({ root: p.root, state: path.dirname(p.redFile).replace(/[\\/][^\\/]+$/, '') }, { ...JSON.parse(fs.readFileSync(path.join(path.dirname(p.redFile), 'plan.json'), 'utf8')) }, red, treeOf), true);
  const stamp = fs.statSync(p.redFile).mtimeMs;
  delivery.check(p.root, p.id);
  assert.equal(fs.statSync(p.redFile).mtimeMs, stamp);
});

test('check vero: test gia verde alla baseline', t => {
  const p = realPlan(t, { files: ['src/v.cjs'], tests: vTest, criteria: oneCriterion('green-green'), initial: { 'src/v.cjs': 'exports.v = () => 2;\n' } });
  put(p.root, 'tests/v.test.cjs', SUITE('../src/v.cjs', 2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  assert.deepEqual(read(p.redFile).results.map(r => [r.kind, r.attributedTo]), [['pass', null]]);
});

test('check vero: asserzione alla baseline quando il comportamento cambia', t => {
  const p = realPlan(t, { files: ['src/v.cjs'], tests: vTest, criteria: oneCriterion('red-green'), initial: { 'src/v.cjs': 'exports.v = () => 1;\n' } });
  put(p.root, 'src/v.cjs', 'exports.v = () => 2;\n');
  put(p.root, 'tests/v.test.cjs', SUITE('../src/v.cjs', 2));
  assert.equal(delivery.check(p.root, p.id).ok, true);
  assert.deepEqual(read(p.redFile).results.map(r => [r.kind, r.attributedTo]), [['assertion', null]]);
});

test('check vero: con un test rosso non si fa la prova e senza criteri non si scrive red.json', t => {
  const p = realPlan(t, { files: ['src/v.cjs'], tests: vTest, criteria: oneCriterion('red-green') });
  put(p.root, 'src/v.cjs', 'exports.v = () => 3;\n');
  put(p.root, 'tests/v.test.cjs', SUITE('../src/v.cjs', 2));
  assert.equal(delivery.check(p.root, p.id).ok, false);
  assert.equal(fs.existsSync(p.redFile), false);
  const q = realPlan(t, { files: ['src/v.cjs'], tests: vTest });
  put(q.root, 'src/v.cjs', 'exports.v = () => 2;\n');
  put(q.root, 'tests/v.test.cjs', SUITE('../src/v.cjs', 2));
  assert.equal(delivery.check(q.root, q.id).ok, true);
  assert.equal(fs.existsSync(q.redFile), false);
});

// Correzioni della revisione
test('proveRed: classifica sul log intero quando la coda ha perso la riga del modulo mancante', t => {
  const s = redSetup(t);
  const runTest = (repo, planId, item, { base }) => {
    fs.writeFileSync(base + '.log', "# Error: Cannot find module '../src/n.cjs'\n" + 'x'.repeat(3000) + '\n');
    return { exitCode: 1, log: base + '.log', ran: 1, tail: 'not ok 1 - tests/t.test.cjs\n' };
  };
  const result = proof.proveRed(s.repo, s.spec, { runTest, git: gitIn, tree: treeOf });
  assert.deepEqual(result.results.map(r => [r.kind, r.attributedTo]), [['load-attributed', 'src/n.cjs']]);
});

test('proveRed: load-env e timeout non restano in cache e si rieseguono', t => {
  for (const error of ['ETIMEDOUT', undefined]) {
    const s = redSetup(t);
    let calls = 0;
    const runTest = (repo, planId, item, { base }) => {
      calls += 1;
      if (error) return { exitCode: null, error, log: base + '.log', ran: 0, tail: '' };
      return { exitCode: 1, log: base + '.log', ran: 1, tail: 'boom' };
    };
    const deps = { runTest, git: gitIn, tree: treeOf };
    proof.proveRed(s.repo, s.spec, deps);
    proof.proveRed(s.repo, s.spec, deps);
    assert.equal(calls, 2);
  }
});

test('proveRed: un esito passeggero non resta in cache per chiave quando cambia un altro test', t => {
  const s = redSetup(t, { criteria: [{ id: 'C1', tests: ['tests/t.test.cjs#x', 'tests/g.test.cjs#y'], expect: 'green-green' }] });
  const runTest = (repo, planId, item, { base }) => ({ exitCode: 1, log: base + '.log', ran: 1, tail: 'boom' });
  const deps = { runTest, git: gitIn, tree: treeOf };
  const first = proof.proveRed(s.repo, s.spec, deps);
  assert.deepEqual(first.results.map(r => r.kind), ['load-env', 'load-env']);
  put(s.repo.root, 'tests/g.test.cjs', 'cambiato');
  const seen = [];
  proof.proveRed(s.repo, s.spec, { ...deps, runTest: (a, b, item, o) => { seen.push(item.file); return runTest(a, b, item, o); } });
  assert.deepEqual(seen, ['tests/t.test.cjs', 'tests/g.test.cjs']);
});

test('classifyBase node: i titoli TAP con escape corrispondono al selettore e al file', () => {
  const sel = { testId: 'tests/a.test.cjs#a #1 \\ b', runner: 'node' };
  assert.equal(proof.classifyBase(sel, run(1, 'not ok 1 - a \\#1 \\\\ b\n', 1), PLAN).kind, 'assertion');
  const file = { testId: 'tests/nuovo.test.cjs', runner: 'node' };
  assert.equal(proof.classifyBase(file, run(1, 'not ok 1 - tests\\\\nuovo.test.cjs\n' + LOAD_TAIL.split('\n').slice(1).join('\n'), 1), PLAN).kind, 'load-env');
});
