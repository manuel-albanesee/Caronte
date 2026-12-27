'use strict';
// Formato dei criteri legati ai test del piano: validateCriteria, linkedTests e aggancio in delivery.plan.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SRC, gitRepo } = require('./helpers/formal-lab.cjs');
const { validateCriteria, linkedTests } = require(path.join(SRC, '.claude', 'routing', 'criteria-proof.cjs'));
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));

const tid = entry => ({ id: entry.file + (entry.name ? '#' + entry.name : ''), runner: entry.runner });
const TESTS = [
  { file: 'tests/a.test.cjs', name: 'somma', runner: 'node' },
  { file: 'tests/b.test.cjs', name: '', runner: 'node' },
  { file: 'Calc.Tests/CalcTests.cs', name: 'Somma', runner: 'dotnet' },
  { file: 'App.Tests/pom.xml', name: 'Somma', runner: 'maven' },
  { file: 'app/build.gradle', name: 'Somma', runner: 'gradle' },
  { file: 'tests/p.test.py', name: 'test_p', runner: 'pytest' },
];
const A = 'tests/a.test.cjs#somma', F = 'tests/b.test.cjs', N = 'Calc.Tests/CalcTests.cs#Somma';
const spec = criteria => ({ files: ['src/a.cjs'], tests: TESTS, ...(criteria === undefined ? {} : { criteria }) });
const crit = (id, extra) => ({ id, description: 'criterio ' + id, ...extra });
const messageOf = criteria => {
  try { validateCriteria(spec(criteria), tid); } catch (error) { return error.message; }
  return null;
};

const ERRORS = [
  ['tests e untestable insieme', [crit('C1', { tests: [A], expect: 'green', untestable: 'motivo' })], 'Criterio C1: indica tests oppure untestable, non entrambi.'],
  ['untestable di soli spazi', [crit('C2', { untestable: '   ' })], 'Criterio C2: untestable richiede un motivo non vuoto.'],
  ['untestable non stringa', [crit('C2', { untestable: 5 })], 'Criterio C2: untestable richiede un motivo non vuoto.'],
  ['tests vuoto', [crit('C3', { tests: [], expect: 'green' })], 'Criterio C3: tests deve elencare ID di test del piano (file#selettore).'],
  ['tests non array', [crit('C3', { tests: A, expect: 'green' })], 'Criterio C3: tests deve elencare ID di test del piano (file#selettore).'],
  ['tests con non stringhe', [crit('C3', { tests: [A, 7], expect: 'green' })], 'Criterio C3: tests deve elencare ID di test del piano (file#selettore).'],
  ['expect mancante', [crit('C5', { tests: [A] })], 'Criterio C5: expect deve essere red-green, green-green o green.'],
  ['expect sconosciuto', [crit('C5', { tests: [A], expect: 'blue' })], 'Criterio C5: expect deve essere red-green, green-green o green.'],
  ['test sconosciuto', [crit('C4', { tests: ['tests/z.test.cjs#x'], expect: 'green' })], 'Criterio C4: test sconosciuto tests/z.test.cjs#x.'],
  ['red-green senza selettore', [crit('C6', { tests: [F], expect: 'red-green' })], 'Criterio C6: red-green richiede un test con selettore.'],
  ['red-green su dotnet', [crit('C7', { tests: [N], expect: 'red-green' })], 'Criterio C7: prova rossa non disponibile per dotnet: usa expect green.'],
  ['green-green su dotnet', [crit('C7', { tests: [N], expect: 'green-green' })], 'Criterio C7: prova rossa non disponibile per dotnet: usa expect green.'],
  ['red-green su maven', [crit('C7', { tests: ['App.Tests/pom.xml#Somma'], expect: 'red-green' })], 'Criterio C7: prova rossa non disponibile per maven: usa expect green.'],
  ['green-green su gradle', [crit('C7', { tests: ['app/build.gradle#Somma'], expect: 'green-green' })], 'Criterio C7: prova rossa non disponibile per gradle: usa expect green.'],
  ['stesso test in red-green e green-green', [crit('C8', { tests: [A], expect: 'red-green' }), crit('C9', { tests: [A], expect: 'green-green' })], 'Test tests/a.test.cjs#somma: legato a criteri red-green e green-green insieme.'],
  ['primo errore in ordine di criteri', [crit('C1', { tests: [A] }), crit('C2', { untestable: ' ' })], 'Criterio C1: expect deve essere red-green, green-green o green.'],
];
for (const [label, criteria, message] of ERRORS) {
  test('validateCriteria rifiuta ' + label, () => assert.equal(messageOf(criteria), message));
}

test('validateCriteria rifiuta con un Error', () => {
  assert.throws(() => validateCriteria(spec([crit('C2', { untestable: '' })]), tid), Error);
});

const VALID = [
  ['un piano senza criteria', undefined],
  ['un criterio di oggi', [crit('V1', {})]],
  ['un criterio misto', [
    crit('V2', { tests: [A], expect: 'red-green' }), crit('V3', { tests: [F, N], expect: 'green' }),
    crit('V4', { untestable: 'serve un dispositivo reale' }), crit('V5', {}),
  ]],
  ['green e red-green sullo stesso test', [crit('V6', { tests: [A], expect: 'red-green' }), crit('V7', { tests: [A], expect: 'green' })]],
  ['green-green su pytest', [crit('V8', { tests: ['tests/p.test.py#test_p'], expect: 'green-green' })]],
];
for (const [label, criteria] of VALID) {
  test('validateCriteria accetta ' + label, () => assert.equal(messageOf(criteria), null));
}

test('linkedTests elenca i test legati in ordine di prima comparsa', () => {
  const links = linkedTests(spec([
    crit('A', { tests: [A], expect: 'red-green' }), crit('B', { tests: [A, F], expect: 'green' }),
    crit('U', { untestable: 'motivo' }), crit('L', {}),
  ]), tid);
  assert.deepEqual(links, [
    { testId: A, runner: 'node', criteria: ['A', 'B'] },
    { testId: F, runner: 'node', criteria: ['B'] },
  ]);
});

test('linkedTests è vuoto senza criteri', () => {
  assert.deepEqual(linkedTests(spec(undefined), tid), []);
});

const planSpec = criteria => ({
  profile: 'implementazione-haiku', files: ['a.txt'], criteria,
  tests: [{ runner: 'node', file: 'uno.test.cjs', selector: 'somma', because: 'prova' }],
});

test('delivery.plan rifiuta con il messaggio di validateCriteria', t => {
  const root = gitRepo(t);
  const criteria = [crit('C1', { tests: ['uno.test.cjs#manca'], expect: 'green' })];
  assert.throws(() => delivery.plan(root, planSpec(criteria)), { message: 'Criterio C1: test sconosciuto uno.test.cjs#manca.' });
});

test('delivery.plan accetta un criterio legato al test del piano e uno di oggi', t => {
  const root = gitRepo(t);
  const criteria = [crit('C1', { tests: ['uno.test.cjs#somma'], expect: 'red-green' }), crit('C2', {})];
  const plan = delivery.plan(root, planSpec(criteria));
  assert.ok(fs.existsSync(path.join(root, '.git', 'claude-routing-work', plan.id, 'plan.json')));
});

test('delivery.plan mantiene il messaggio generico per id e descrizioni', t => {
  const root = gitRepo(t);
  assert.throws(() => delivery.plan(root, planSpec([{ id: 'C1' }])), { message: 'criteria deve contenere ID univoci e descrizioni non vuote.' });
});

// Mutanti di criteria-proof.cjs: attribuzione, titoli, prova rossa con dipendenze finte, vista dei criteri.
const pxOs = require('node:os');
const pxLab = require('./helpers/formal-lab.cjs');
const pxProof = require(path.join(pxLab.SRC, '.claude', 'routing', 'criteria-proof.cjs'));

const pxDir = t => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(pxOs.tmpdir(), 'px-proof-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const pxClassify = (testId, runner, tail, exitCode, plan) => {
  const { kind, attributedTo } = pxProof.classifyBase({ testId, runner }, { exitCode, tail, ran: 1 }, plan);
  return [kind, attributedTo];
};
const pxClock = values => {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
};
const pxGit = () => '';

test('validateCriteria: un criterio con expect e senza tests non e un errore', () => {
  assert.doesNotThrow(() => validateCriteria(spec([crit('M1', { expect: 'red-green' })]), tid));
});

const PX_MISSING = "# Error: Cannot find module '../";
for (const [label, plan, module] of [
  ['cartella tests', ['tests/helper.cjs'], 'tests/helper.cjs'],
  ['suffisso .test', ['src/a.test.cjs'], 'src/a.test.cjs'],
  ['suffisso .spec', ['lib/a.spec.js'], 'lib/a.spec.js'],
]) {
  test('classifyBase non attribuisce un file di test: ' + label, () => {
    assert.deepEqual(pxClassify('tests/n.test.cjs', 'node', PX_MISSING + module + "'\n", 1, plan), ['load-env', null]);
  });
}
test('classifyBase non attribuisce un test_*.py', () => {
  assert.deepEqual(pxClassify('tests/test_m.py#t', 'pytest', "E No module named 'pkg.test_x'", 2, ['pkg/test_x.py']), ['load-env', null]);
});
test('classifyBase attribuisce un modulo del piano che non e un test', () => {
  assert.deepEqual(pxClassify('tests/n.test.cjs', 'node', PX_MISSING + "src/helper.cjs'\n", 1, ['src/helper.cjs']), ['load-attributed', 'src/helper.cjs']);
});
test('classifyBase attribuisce un modulo nominato senza cartella, solo a un confine di cartella', () => {
  const plan = ['src/nuovo.cjs'];
  assert.deepEqual(pxClassify('tests/n.test.cjs', 'node', "Cannot find module 'nuovo'\n", 1, plan), ['load-attributed', 'src/nuovo.cjs']);
  assert.deepEqual(pxClassify('tests/n.test.cjs', 'node', "Cannot find module 'uovo'\n", 1, plan), ['load-env', null]);
});
for (const [label, title] of [
  ['uguale', 'tests/nuovo.test.cjs'],
  ['suffisso del file', 'nuovo.test.cjs'],
  ['percorso assoluto', '/work/tests/nuovo.test.cjs'],
]) {
  test('classifyBase node: il titolo del file (' + label + ') non e un test fallito', () => {
    assert.deepEqual(pxClassify('tests/nuovo.test.cjs', 'node', 'not ok 1 - ' + title + '\n', 1, []), ['load-env', null]);
  });
}
test('classifyBase node: un titolo di test diverso dal file e una asserzione', () => {
  assert.deepEqual(pxClassify('tests/nuovo.test.cjs', 'node', 'not ok 1 - somma\n', 1, []), ['assertion', null]);
});

function pxSetup(t, selectors, extra = {}) {
  const root = pxDir(t), state = pxDir(t), tmpRoot = pxDir(t), logs = pxDir(t);
  fs.mkdirSync(path.join(state, 'p1'));
  pxLab.put(root, 'tests/n.test.cjs', '// x\n');
  const ids = selectors.map(selector => 'tests/n.test.cjs#' + selector);
  const spec = {
    id: 'p1', baseline: 'b', files: ['src/n.cjs'],
    tests: selectors.map(selector => ({ file: 'tests/n.test.cjs', selector, runner: 'node' })),
    criteria: [{ id: 'C1', description: 'd', expect: 'red-green', tests: ids }],
  };
  const calls = [];
  const runTest = (repo, id, entry, opts) => {
    calls.push({ selector: entry.selector, base: opts.base, root: opts.root });
    return { exitCode: 1, ran: 1, log: pxLab.put(logs, entry.selector + '.log', 'not ok 1 - ' + entry.selector + '\n') };
  };
  const deps = { git: pxGit, tmpRoot, tree: () => 'T', runTest, now: () => 1000, ...extra };
  return { repo: { root, state }, spec, deps, calls, file: path.join(state, 'p1', 'red.json') };
}

test('proveRed legge il log intero e numera le cartelle di esecuzione da 1', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a', 'b']);
  const receipt = pxProof.proveRed(repo, spec, deps);
  assert.deepEqual(receipt.results.map(item => item.kind), ['assertion', 'assertion']);
  assert.deepEqual(calls.map(call => path.basename(call.base)), ['1', '2']);
  assert.equal(path.dirname(calls[0].base), path.dirname(calls[1].base));
  assert.notEqual(calls[0].root, repo.root);
});

test('proveRed ignora la cache di una baseline diversa', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a']);
  pxProof.proveRed(repo, spec, deps);
  pxProof.proveRed(repo, spec, deps);
  assert.equal(calls.length, 1);
  pxProof.proveRed(repo, { ...spec, baseline: 'c' }, deps);
  assert.equal(calls.length, 2);
});

test('proveRed: il budget scaduto a pari tempo da un esito timeout senza eseguire', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a'], { budgetMs: 100, now: pxClock([1000, 1100]) });
  const receipt = pxProof.proveRed(repo, spec, deps);
  assert.equal(calls.length, 0);
  assert.deepEqual(receipt.results, [{ testId: 'tests/n.test.cjs#a', runner: 'node', kind: 'timeout', exitCode: null, ran: 0, log: null, attributedTo: null, key: null }]);
});

test('proveRed: sotto il budget il test viene eseguito', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a'], { budgetMs: 100, now: pxClock([1000, 1099]) });
  pxProof.proveRed(repo, spec, deps);
  assert.equal(calls.length, 1);
});

function pxWithBudgetEnv(value, body) {
  const previous = process.env.CARONTE_RED_BUDGET_MS;
  process.env.CARONTE_RED_BUDGET_MS = value;
  try { body(); } finally {
    if (previous === undefined) delete process.env.CARONTE_RED_BUDGET_MS; else process.env.CARONTE_RED_BUDGET_MS = previous;
  }
}

test('proveRed: CARONTE_RED_BUDGET_MS=0 usa il budget predefinito', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a']);
  pxWithBudgetEnv('0', () => pxProof.proveRed(repo, spec, deps));
  assert.equal(calls.length, 1);
});

test('proveRed: CARONTE_RED_BUDGET_MS positivo limita il tempo', t => {
  const { repo, spec, deps, calls } = pxSetup(t, ['a'], { now: pxClock([0, 5000]) });
  pxWithBudgetEnv('5000', () => pxProof.proveRed(repo, spec, deps));
  assert.equal(calls.length, 0);
});

test('proveRed scrive la ricevuta con un file temporaneo accanto a red.json', t => {
  const { repo, spec, deps, file } = pxSetup(t, ['a'], { budgetMs: 0 });
  const renames = [];
  const original = fs.renameSync;
  fs.renameSync = (from, to) => { renames.push([from, to]); return original(from, to); };
  try { pxProof.proveRed(repo, spec, deps); } finally { fs.renameSync = original; }
  assert.equal(renames.length, 1);
  const [from, to] = renames[0];
  assert.equal(to, file);
  assert.ok(from.startsWith(file + '.') && from.endsWith('.tmp'));
  assert.equal(from.length, file.length + 1 + 36 + 4);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).baseline, 'b');
});

function pxBuild(t, git) {
  const root = pxDir(t), tmpRoot = pxDir(t);
  return pxProof.buildBase({ root }, { files: [], baseline: 'b' }, [], { git, tmpRoot });
}

test('buildBase tollera la cartella dell indice rimossa dal git', t => {
  const git = (cwd, args, env) => {
    if (env && env.GIT_INDEX_FILE) fs.rmSync(path.dirname(env.GIT_INDEX_FILE), { recursive: true, force: true });
    return '';
  };
  const base = pxBuild(t, git);
  assert.doesNotThrow(() => base.cleanup());
});

test('buildBase tollera un file modificato che non esiste piu nella sorgente', t => {
  const git = (cwd, args) => (args[0] === 'diff' ? 'gone.txt\0' : '');
  const base = pxBuild(t, git);
  assert.equal(fs.existsSync(path.join(base.dir, 'gone.txt')), false);
  base.cleanup();
});

test('buildBase: cleanup tollera la copia gia rimossa', t => {
  const base = pxBuild(t, pxGit);
  fs.rmSync(base.dir, { recursive: true, force: true });
  assert.doesNotThrow(() => base.cleanup());
});

test('buildBase non crea node_modules se la sorgente non lo ha, e lo collega se c e', t => {
  const bare = pxBuild(t, pxGit);
  assert.equal(fs.lstatSync(path.join(bare.dir, 'node_modules'), { throwIfNoEntry: false }), undefined);
  bare.cleanup();
  const root = pxDir(t), tmpRoot = pxDir(t);
  fs.mkdirSync(path.join(root, 'node_modules'));
  const base = pxProof.buildBase({ root }, { files: [], baseline: 'b' }, [], { git: pxGit, tmpRoot });
  assert.ok(fs.lstatSync(path.join(base.dir, 'node_modules')).isSymbolicLink());
  base.cleanup();
  assert.ok(fs.existsSync(path.join(root, 'node_modules')));
});

function pxViewSetup(t) {
  const made = pxSetup(t, ['a']);
  const spec = { ...made.spec, criteria: [...made.spec.criteria, { id: 'C2', description: 'd2', expect: 'green', tests: ['tests/n.test.cjs#a'] }] };
  pxProof.proveRed(made.repo, spec, made.deps);
  return { ...made, spec, dir: path.dirname(made.file) };
}
const pxStatuses = (made, input) => pxProof.criteriaView(made.repo, made.spec, made.dir, { report: {}, isolated: false, tree: () => 'T', ...input }).criteria.map(item => item.status);

test('criteriaView: stati con controlli e prova rossa freschi', t => {
  const made = pxViewSetup(t);
  assert.deepEqual(pxStatuses(made, { checks: 'pass', freshness: 'current' }), ['soddisfatto', 'soddisfatto-solo-verde']);
});

test('criteriaView: controlli non correnti o non passati lasciano non verificato', t => {
  const made = pxViewSetup(t);
  const open = ['non verificato', 'non verificato'];
  assert.deepEqual(pxStatuses(made, { checks: 'pass', freshness: 'stale' }), open);
  assert.deepEqual(pxStatuses(made, { checks: 'fail', freshness: 'current' }), open);
});

test('criteriaView: una prova rossa non fresca non vale', t => {
  const made = pxViewSetup(t);
  assert.deepEqual(pxStatuses(made, { checks: 'pass', freshness: 'current', tree: () => 'ALTRO' }), ['non verificato', 'soddisfatto-solo-verde']);
});

test('linkedCriteria riporta solo le evidenze testuali come workerClaim', t => {
  const made = pxViewSetup(t);
  const reported = new Map([['C1', { evidence: 'prova' }], ['C2', { evidence: 5 }]]);
  const items = pxProof.linkedCriteria(made.repo, made.spec, made.dir, {
    result: { checks: 'pass', freshness: 'current' }, reported, fallback: () => ({}), tree: () => 'T',
  });
  assert.deepEqual(items.map(item => item.workerClaim), ['prova', null]);
});

// enforceStrictTool: strumenti ammessi, segreti, dati privati, glob .git, stato .git, root e cwd assenti
const esHome = require('node:os').homedir();
const esRun = (root, event) => delivery.enforceStrictTool(event, root);
const esDenied = (root, event, pattern) => assert.throws(() => esRun(root, event), pattern);

test('enforceStrictTool: Read, Grep e Glob ammessi restituiscono true', t => {
  const root = gitRepo(t);
  assert.equal(esRun(root, { tool_name: 'Read', tool_input: { file_path: 'a.txt' }, cwd: root }), true);
  assert.equal(esRun(root, { tool_name: 'Grep', tool_input: { pattern: 'x', glob: '*.js' }, cwd: root }), true);
  assert.equal(esRun(root, { tool_name: 'Glob', tool_input: { pattern: 'src/**/*.js' }, cwd: root }), true);
  assert.equal(esRun(root, { tool_name: 'Read', cwd: root }), true);
});

test('enforceStrictTool: percorso di segreti negato per file_path e pattern', t => {
  const root = gitRepo(t);
  esDenied(root, { tool_name: 'Read', tool_input: { file_path: '.env' }, cwd: root }, /percorso di segreti.*\(file_path\)/);
  esDenied(root, { tool_name: 'Grep', tool_input: { pattern: '.ssh/id_rsa' }, cwd: root }, /percorso di segreti.*\(pattern\)/);
});

test('enforceStrictTool: dati privati della home negati', t => {
  const root = gitRepo(t);
  const target = path.join(esHome, '.claude', 'history.jsonl');
  esDenied(root, { tool_name: 'Read', tool_input: { file_path: target }, cwd: root }, /dati privati dell'utente.*\(file_path\)/);
  esDenied(root, { tool_name: 'Grep', tool_input: { pattern: 'x', path: target }, cwd: root }, /dati privati dell'utente.*\(path\)/);
});

test('enforceStrictTool: segmento .git in Glob.pattern e Grep.glob negato, altrove no', t => {
  const root = gitRepo(t);
  esDenied(root, { tool_name: 'Glob', tool_input: { pattern: '.git/**' }, cwd: root }, /\.git\) non è raggiungibile.*\(pattern\)/);
  esDenied(root, { tool_name: 'Grep', tool_input: { pattern: 'x', glob: '**/.git/**' }, cwd: root }, /non è raggiungibile.*\(glob\)/);
  assert.equal(esRun(root, { tool_name: 'Read', tool_input: { pattern: '.git/**' }, cwd: root }), true);
  assert.equal(esRun(root, { tool_name: 'Grep', tool_input: { pattern: '.git/**' }, cwd: root }), true);
  assert.equal(esRun(root, { tool_name: 'Glob', tool_input: { glob: '.git/**' }, cwd: root }), true);
});

test('enforceStrictTool: stato .git relativo a cwd, e a root senza cwd', t => {
  const root = gitRepo(t);
  const sub = path.join(root, 'sub');
  fs.mkdirSync(sub, { recursive: true });
  esDenied(root, { tool_name: 'Read', tool_input: { file_path: '../.git/HEAD' }, cwd: sub }, /stato host.*\(file_path\)/);
  esDenied(root, { tool_name: 'Grep', tool_input: { pattern: 'x', path: '.git' } }, /stato host.*\(path\)/);
  assert.equal(esRun(root, { tool_name: 'Read', tool_input: { file_path: 'a.txt' }, cwd: sub }), true);
});

test('enforceStrictTool: root assente con cwd presente e con entrambi assenti', () => {
  assert.equal(esRun(undefined, { tool_name: 'Read', tool_input: { file_path: '.claude/history.jsonl' }, cwd: '/tmp' }), true);
  esDenied(undefined, { tool_name: 'Read', tool_input: { file_path: '.claude/history.jsonl' }, cwd: esHome }, /dati privati dell'utente/);
  assert.equal(esRun(undefined, { tool_name: 'Read', tool_input: { file_path: 'src/a.js' } }), true);
});

test('enforceStrictTool: mcp__fsr__ ammesso e negato, altro strumento negato', t => {
  const root = gitRepo(t);
  assert.equal(esRun(root, { tool_name: 'mcp__fsr__search_capabilities' }), true);
  esDenied(root, { tool_name: 'mcp__fsr__write_thing' }, /strumento FSR non di sola lettura.*mcp__fsr__write_thing/);
  esDenied(root, { tool_name: 'Bash', tool_input: { command: 'ls' } }, /strumento non consentito.*Bash/);
  esDenied(root, {}, /strumento non consentito/);
});

test('delivery.plan: comando da lanciare e file di controllo rifiutati in scrittura', t => {
  const root = gitRepo(t);
  const plan = delivery.plan(root, planSpec(undefined));
  assert.match(plan.command, /delivery\.cjs"? check [0-9a-f-]{36}$/);
  assert.ok(plan.command.endsWith(' check ' + plan.id));
  const reserved = { ...planSpec(undefined), files: ['.claude/routing/nuovo.cjs'] };
  assert.throws(() => delivery.plan(root, reserved), /File di controllo riservato/);
});
