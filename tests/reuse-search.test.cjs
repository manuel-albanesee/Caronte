'use strict';
// Test di reuse-search (fase 02_ricerca, R1-R21): cartelle temporanee, nessuna dipendenza dal repository reale.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const RS = require('../tools/ptc-local/reuse-search.cjs');
const {
  parseArgs, splitIdent, stem, wordsOf, queryConcepts, keepFile, listFiles, readSource, buildIndex, usageOf,
  docFreq, majorityKnown, scoreEntry, threshold, rank, formatText, formatJson, search, main, GLOSSARY, LIMITS,
} = RS;

const CLI = path.join(__dirname, '..', 'tools', 'ptc-local', 'reuse-search.cjs');
const USO = 'node tools/ptc-local/reuse-search.cjs [--json] [--root DIR] [--limit N] <obiettivo>';

function tmpDir(t) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rs-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function project(t, files) {
  const root = tmpDir(t);
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  return root;
}
const ORIGINAL_LIMITS = { ...LIMITS };
function withLimits(t, patch) {
  Object.assign(LIMITS, patch);
  t.after(() => Object.assign(LIMITS, ORIGINAL_LIMITS));
}
const sink = () => { const s = { text: '', write(x) { s.text += x; } }; return s; };
function runMain(argv, cwd) {
  const stdout = sink();
  const stderr = sink();
  const code = main(argv, { stdout, stderr, cwd });
  return { code, out: stdout.text, err: stderr.text };
}
const filler = (n) => Array.from({ length: n }, (_, i) => `function zz${i}() {}`).join('\n') + '\n';
const READER = '// Read a JSON file from disk\nfunction readJson(file) {}\nmodule.exports = { readJson };\n';
const corpus = (extra = {}) => ({ 'lib/reader.cjs': READER, 'lib/filler.cjs': filler(60), ...extra });
const indexOf = (root) => buildIndex(root, listFiles(root).files);
const entryOf = (index, name) => index.entries.find((e) => e.name === name);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('R1 splitIdent', () => {
  assert.deepEqual(splitIdent('readJSONFile'), ['read', 'json', 'file']);
  assert.deepEqual(splitIdent('resolveGitDir'), ['resolve', 'git', 'dir']);
  assert.deepEqual(splitIdent('sha256'), ['sha256', 'sha']);
  assert.deepEqual(splitIdent('sha256Hex'), ['sha256', 'sha', 'hex']);
  assert.deepEqual(splitIdent('snake_case-name'), ['snake', 'case', 'name']);
  assert.deepEqual(splitIdent('$x'), ['x']);
  assert.deepEqual(splitIdent(''), []);
  assert.deepEqual(splitIdent('256'), ['256']);
  assert.deepEqual(splitIdent('256bit'), ['256bit']);
  assert.deepEqual(splitIdent('a1_b2'), ['a1', 'a', 'b2', 'b']);
});

test('R2 stem', () => {
  const table = {
    files: 'fil', file: 'fil', parsing: 'pars', parsed: 'pars', parse: 'pars', canonically: 'canonical', processes: 'process',
    pass: 'pass', ass: 'ass', use: 'use', gli: 'gli', leggere: 'legg', azioni: 'azion', velocemente: 'veloce',
    cando: 'cand', dire: 'dir', size: 'siz', json: 'json', casa: 'cas', ab: 'ab', abs: 'abs', read: 'read',
  };
  for (const [word, expected] of Object.entries(table)) assert.equal(stem(word), expected, word);
});

test('R3 wordsOf, queryConcepts e glossario', () => {
  assert.deepEqual(wordsOf('città più'), ['citt']);
  assert.deepEqual(wordsOf('Leggi il file JSON, la funzione'), ['legg', 'fil', 'json']);
  assert.deepEqual(wordsOf('x readJson'), ['read', 'json']);
  assert.deepEqual(wordsOf('fs id'), ['fs', 'id']);
  assert.deepEqual(GLOSSARY.get('legg'), ['read', 'load']);
  assert.deepEqual(GLOSSARY.get('configuration'), ['config']);
  const c = queryConcepts('Leggi il file JSON, funzione file');
  assert.deepEqual(c.map((x) => x.word), ['legg', 'fil', 'json']);
  assert.deepEqual([...c[0].forms], ['legg', 'read', 'load']);
  assert.deepEqual([...c[1].forms], ['fil']);
  assert.equal(queryConcepts('constructor').length, 1);
  assert.equal(queryConcepts('uno due tre'.split(' ').concat(Array.from({ length: 20 }, (_, i) => 'parola' + 'abcdefghijklmnopqrst'[i])).join(' ')).length, 12);
});

test('parseArgs', () => {
  const base = { goal: '', json: false, help: false, root: null, limit: 5 };
  assert.deepEqual(parseArgs(['leggi', 'un', 'file']), { ...base, goal: 'leggi un file' });
  assert.deepEqual(parseArgs(['--json', '--root', 'd', '--limit', '3', 'x y']), { ...base, json: true, root: 'd', limit: 3, goal: 'x y' });
  assert.deepEqual(parseArgs(['--', '--json', '--', 'a']), { ...base, goal: '--json -- a' });
  assert.deepEqual(parseArgs(['-x', 'a']), { ...base, goal: '-x a' });
  assert.deepEqual(parseArgs(['--help']), { ...base, help: true });
  assert.throws(() => parseArgs([]), { message: 'obiettivo mancante. Uso: ' + USO });
  assert.throws(() => parseArgs(['  ']), { message: 'obiettivo mancante. Uso: ' + USO });
  assert.throws(() => parseArgs(['--zzz', 'a']), { message: 'opzione sconosciuta: --zzz' });
  assert.throws(() => parseArgs(['--constructor', 'a']), { message: 'opzione sconosciuta: --constructor' });
  assert.throws(() => parseArgs(['--root']), { message: '--root richiede un valore' });
  for (const bad of ['0', '6', '7', 'x', '12', '']) {
    assert.throws(() => parseArgs(['--limit', bad, 'a']), { message: '--limit deve essere un intero da 1 a 5' }, bad);
  }
  assert.throws(() => parseArgs(['--limit']), { message: '--limit deve essere un intero da 1 a 5' });
  assert.equal(parseArgs(['--limit', '1', 'a']).limit, 1);
  assert.equal(parseArgs(['--limit', '5', 'a']).limit, 5);
  assert.equal(parseArgs(['x'.repeat(300)]).goal.length, 300);
  assert.throws(() => parseArgs(['x'.repeat(301)]), { message: 'obiettivo oltre 300 caratteri' });
});

test('keepFile e threshold', () => {
  assert.equal(keepFile('a/b.js'), true);
  assert.equal(keepFile('a/b.CJS'), true);
  assert.equal(keepFile('b.mjs'), true);
  assert.equal(keepFile('b.ts'), false);
  assert.equal(keepFile('a.min.js'), false);
  assert.equal(keepFile('a.bundle.js'), false);
  assert.equal(keepFile('a.minx.js'), true);
  for (const seg of ['node_modules', '.git', '.icm', 'target', 'dist', 'build', 'coverage', 'vendor', 'fixtures', '.claude-routing-backups', 'caronte-routing', 'claude-routing-work']) {
    assert.equal(keepFile(`x/${seg}/a.js`), false, seg);
  }
  assert.equal(keepFile('buildx/a.js'), true);
  near(threshold(0), 0);
  near(threshold(9), 1.95 * Math.log(10));
});

test('R9 con Git un file ignorato non e indicizzato', (t) => {
  const root = project(t, { '.gitignore': 'ignored.cjs\n', 'ignored.cjs': 'function a() {}', 'kept.cjs': 'function b() {}', 'sub/c.js': 'x', 'node_modules/n.cjs': 'x' });
  cp.execFileSync('git', ['init', '-q'], { cwd: root });
  assert.deepEqual(listFiles(root), { files: ['kept.cjs', 'sub/c.js'], truncated: false, source: 'git' });
});

test('R10 senza Git i segmenti esclusi e i symlink non sono visitati', (t) => {
  const root = project(t, {
    'a.cjs': 'x', 'sub/b.js': 'x', 'node_modules/x.cjs': 'x', '.icm/y.cjs': 'x', 'target/z.cjs': 'x', 'fixtures/f.cjs': 'x', 'sub/readme.md': 'x',
  });
  assert.deepEqual(listFiles(root), { files: ['a.cjs', 'sub/b.js'], truncated: false, source: 'walk' });
  try { fs.symlinkSync(path.join(root, 'sub'), path.join(root, 'ln'), 'dir'); } catch { return; }
  assert.deepEqual(listFiles(root).files, ['a.cjs', 'sub/b.js']);
});

test('R10 limiti della visita: profondita e voci viste', (t) => {
  const root = project(t, { 'a.cjs': 'x', 'd1/b.cjs': 'x', 'd1/d2/c.cjs': 'x' });
  withLimits(t, { maxDepth: 1 });
  assert.deepEqual(listFiles(root).files, ['a.cjs', 'd1/b.cjs']);
  withLimits(t, { maxDepth: 16, maxSeen: 2 });
  assert.deepEqual(listFiles(root), { files: ['a.cjs'], truncated: true, source: 'walk' });
  withLimits(t, { maxSeen: 3 });
  assert.deepEqual(listFiles(root).files, ['a.cjs', 'd1/b.cjs']);
});

test('R10 con i tetti l ordine di visita e per nome, e dopo il tetto dei file non si legge altro', (t) => {
  const root = project(t, { 'a.cjs': 'x', 'b.cjs': 'x', 'c.cjs': 'x', 'd.cjs': 'x' });
  const real = fs.readdirSync;
  const order = (dir, reverse) => t.mock.method(fs, 'readdirSync', (...args) => {
    const list = real(...args).sort((x, y) => (x.name < y.name ? -1 : 1));
    return reverse ? list.reverse() : list;
  });
  withLimits(t, { maxSeen: 2 });
  for (const reverse of [false, true]) {
    const m = order(root, reverse);
    assert.deepEqual(listFiles(root), { files: ['a.cjs', 'b.cjs'], truncated: true, source: 'walk' });
    m.mock.restore();
  }
  withLimits(t, { maxSeen: 20000, maxFiles: 1 });
  const deep = project(t, { 'a.cjs': 'x', 'b.cjs': 'x', 'z/c.cjs': 'x' });
  const spy = t.mock.method(fs, 'readdirSync');
  assert.deepEqual(listFiles(deep), { files: ['a.cjs'], truncated: true, source: 'walk' });
  assert.equal(spy.mock.callCount(), 1);
  spy.mock.restore();
});

test('R10 con Git il taglio ai file vale solo oltre il tetto', (t) => {
  const root = project(t, { 'a.cjs': 'x', 'b.cjs': 'x', 'c.cjs': 'x' });
  cp.execFileSync('git', ['init', '-q'], { cwd: root });
  withLimits(t, { maxFiles: 3 });
  assert.deepEqual(listFiles(root), { files: ['a.cjs', 'b.cjs', 'c.cjs'], truncated: false, source: 'git' });
  withLimits(t, { maxFiles: 2 });
  assert.deepEqual(listFiles(root), { files: ['a.cjs', 'b.cjs'], truncated: true, source: 'git' });
});

test('R11 un symlink verso un file esterno non e letto', (t) => {
  const outside = project(t, { 'secret.cjs': 'function secret() {}', 'dir/x.cjs': 'function viaDir() {}' });
  const root = project(t, { 'ok.cjs': 'function ok() {}' });
  try {
    fs.symlinkSync(path.join(outside, 'secret.cjs'), path.join(root, 'link.cjs'));
    fs.symlinkSync(path.join(outside, 'dir'), path.join(root, 'linkdir'), 'dir');
  } catch (e) { t.skip('symlink negato: ' + e.code); return; }
  assert.equal(readSource(root, 'ok.cjs'), 'function ok() {}');
  assert.equal(readSource(root, 'link.cjs'), null);
  assert.equal(readSource(root, 'linkdir/x.cjs'), null);
  const index = buildIndex(root, ['ok.cjs', 'link.cjs', 'linkdir/x.cjs']);
  assert.equal(index.skipped, 2);
  assert.deepEqual(index.entries.map((e) => e.name), ['ok']);
});

test('R12 file grandi saltati, tetti dei file e dei byte', (t) => {
  const root = project(t, { 'exact.cjs': 'x'.repeat(262144), 'big.cjs': 'x'.repeat(262145), 'dir.cjs/inner.txt': 'x' });
  assert.equal(readSource(root, 'exact.cjs').length, 262144);
  assert.equal(readSource(root, 'big.cjs'), null);
  assert.equal(readSource(root, 'dir.cjs'), null);
  assert.equal(readSource(root, 'ghost.cjs'), null);
  assert.equal(buildIndex(root, ['big.cjs', 'exact.cjs']).skipped, 1);
  const many = project(t, { 'a.cjs': 'x', 'b.cjs': 'x', 'c.cjs': 'x' });
  withLimits(t, { maxFiles: 2 });
  assert.deepEqual(listFiles(many), { files: ['a.cjs', 'b.cjs'], truncated: true, source: 'walk' });
  withLimits(t, { maxFiles: 3 });
  assert.equal(listFiles(many).truncated, false);
  withLimits(t, { maxTotalBytes: 2 });
  const idx = buildIndex(many, ['a.cjs', 'b.cjs', 'c.cjs']);
  assert.equal(idx.truncated, true);
  assert.equal(idx.tokensByFile.size, 2);
  assert.equal(buildIndex(many, ['a.cjs', 'b.cjs']).truncated, false);
  withLimits(t, { maxTotalBytes: 1 });
  const gone = buildIndex(many, ['ghost.cjs', 'a.cjs']);
  assert.deepEqual([gone.truncated, gone.skipped, gone.tokensByFile.size], [false, 1, 1]);
});

test('R13 sintassi rotta o file illeggibile: saltato senza errori', (t) => {
  const root = project(t, { 'broken.cjs': 'function ( {{{ "unterminated\n/* aperto', 'ok.cjs': 'function fine() {}' });
  const index = buildIndex(root, ['broken.cjs', 'ghost.cjs', 'ok.cjs']);
  assert.equal(index.skipped, 1);
  assert.equal(entryOf(index, 'fine').file, 'ok.cjs');
  assert.deepEqual(index.entries.filter((e) => e.file === 'broken.cjs'), []);
});

test('buildIndex: un file che non si lascia indicizzare e saltato', (t) => {
  const root = project(t, { 'bad.cjs': 'function bad() {}', 'ok.cjs': 'function good() {}' });
  const jsDeps = require('../tools/ptc-local/js-deps.cjs');
  const real = jsDeps.tokenize;
  t.mock.method(jsDeps, 'tokenize', (text) => { if (text.includes('bad')) throw new Error('boom'); return real(text); });
  const index = buildIndex(root, ['bad.cjs', 'ok.cjs']);
  assert.equal(index.skipped, 1);
  assert.deepEqual(index.entries.map((e) => e.name), ['good']);
  assert.deepEqual([...index.tokensByFile.keys()], ['ok.cjs']);
});

test('buildIndex: voci, test e importatori', (t) => {
  const root = project(t, {
    'lib/mod.cjs': '// Legge un file\nfunction readFileJson(src, dest) {}\nclass Box {}\nmodule.exports = { readFileJson };\n',
    'tests/mod.test.cjs': 'const { readFileJson } = require("../lib/mod.cjs");\nfunction inTest() {}\n',
    'x.spec.js': 'function inSpec() {}',
  });
  const index = indexOf(root);
  assert.deepEqual(index.entries.map((e) => e.name), ['readFileJson', 'Box']);
  const e = entryOf(index, 'readFileJson');
  const { fields, ...rest } = e;
  assert.deepEqual(rest, {
    name: 'readFileJson', kind: 'function', file: 'lib/mod.cjs', line: 2, endLine: 2, params: 'src,dest', exported: true,
    comment: 'Legge un file', signature: 'readFileJson(src,dest)',
  });
  assert.deepEqual([...fields.name], ['read', 'fil', 'json']);
  assert.deepEqual([...fields.comment].sort(), ['fil', 'legg', 'load', 'read']);
  assert.deepEqual([...fields.params], ['src', 'dest']);
  assert.deepEqual([...fields.path], ['mod', 'lib']);
  assert.equal(entryOf(index, 'Box').signature, 'class Box');
  assert.deepEqual(index.testFiles, ['tests/mod.test.cjs', 'x.spec.js']);
  assert.equal(index.tokensByFile.size, 3);
  assert.equal(index.depsByFile.get('tests/mod.test.cjs').length, 1);
  assert.equal(index.skipped, 0);
  assert.equal(index.truncated, false);
  const long = project(t, { 'l.cjs': `function f(${'a'.repeat(100)}) {}` });
  assert.equal(indexOf(long).entries[0].signature.length, 80);
  assert.equal(indexOf(long).entries[0].signature.endsWith('…'), true);
});

test('R8 chiamanti via require relativo e test importa', (t) => {
  const root = project(t, {
    'lib/mod.cjs': 'function readFileJson(p) {}\nmodule.exports = { readFileJson };\n',
    'lib/user.cjs': "const { readFileJson } = require('./mod.cjs');\nreadFileJson(1);\n",
    'lib/user2.cjs': "const m = require('./mod');\nm.readFileJson(2);\n",
    'lib/other.cjs': "const m = require('./mod');\nm.nothing();\n",
    'lib/unrelated.cjs': 'readFileJson(3);\n',
    'lib/dyn.cjs': "const m = require(name);\nconst r = require('pkg');\nreadFileJson(4);\n",
    'tests/mod.test.cjs': "const { readFileJson } = require('../lib/mod.cjs');\nreadFileJson(0);\n",
  });
  const index = indexOf(root);
  assert.deepEqual(usageOf(entryOf(index, 'readFileJson'), index), {
    callerFiles: 3,
    sample: ['lib/mod.cjs', 'lib/user.cjs', 'lib/user2.cjs'],
    test: { file: 'tests/mod.test.cjs', kind: 'importa' },
  });
});

test('R8 uso: sample massimo 3, il file stesso conta solo con due occorrenze', (t) => {
  const files = { 'lib/mod.cjs': 'function once() {}\n' };
  for (const n of [1, 2, 3, 4]) files[`lib/u${n}.cjs`] = `require('./mod.cjs'); once();\n`;
  const index = indexOf(project(t, files));
  assert.deepEqual(usageOf(entryOf(index, 'once'), index), {
    callerFiles: 4, sample: ['lib/u1.cjs', 'lib/u2.cjs', 'lib/u3.cjs'], test: null,
  });
});

test('R8 test nomina e nessuno', (t) => {
  const mod = 'function readFileJson(p) {}\nmodule.exports = { readFileJson };\n';
  const nomina = indexOf(project(t, {
    'lib/mod.cjs': mod,
    'tests/a.test.cjs': "const m = require(path.join(__dirname, '..', 'lib', 'mod.cjs'));\nm.readFileJson(1);\n",
    'tests/b.test.cjs': "const { readFileJson } = require('../lib/mod.cjs');\nreadFileJson(1);\n",
  }));
  assert.deepEqual(usageOf(entryOf(nomina, 'readFileJson'), nomina).test, { file: 'tests/b.test.cjs', kind: 'importa' });
  const soloNomina = indexOf(project(t, {
    'lib/mod.cjs': mod,
    'tests/b.test.cjs': "const m = require(path.join(__dirname, '..', 'lib', 'mod.cjs'));\nm.readFileJson(1);\n",
  }));
  assert.deepEqual(usageOf(entryOf(soloNomina, 'readFileJson'), soloNomina).test, { file: 'tests/b.test.cjs', kind: 'nomina' });
  const omonima = indexOf(project(t, {
    'lib/mod.cjs': mod,
    'tests/b.test.cjs': "require(path.join(__dirname, '..', 'lib', 'mod.cjs'));\nfunction readFileJson() {}\nreadFileJson();\n",
  }));
  assert.equal(usageOf(entryOf(omonima, 'readFileJson'), omonima).test, null);
  const senzaModulo = indexOf(project(t, { 'lib/mod.cjs': mod, 'tests/b.test.cjs': 'readFileJson(1);\n' }));
  assert.equal(usageOf(entryOf(senzaModulo, 'readFileJson'), senzaModulo).test, null);
  const senzaNome = indexOf(project(t, { 'lib/mod.cjs': mod, 'tests/b.test.cjs': "require(path.join('lib', 'mod.cjs'));\n" }));
  assert.equal(usageOf(entryOf(senzaNome, 'readFileJson'), senzaNome).test, null);
  const importaSenzaNome = indexOf(project(t, { 'lib/mod.cjs': mod, 'tests/b.test.cjs': "require('../lib/mod.cjs');\n" }));
  assert.equal(usageOf(entryOf(importaSenzaNome, 'readFileJson'), importaSenzaNome).test, null);
});

test('docFreq e scoreEntry', () => {
  const sets = (o) => ({ name: new Set(o.name || []), comment: new Set(o.comment || []), params: new Set(o.params || []), path: new Set(o.path || []) });
  const entries = [
    { fields: sets({ name: ['read'] }) }, { fields: sets({ comment: ['file'] }) }, { fields: sets({ params: ['file'] }) },
    { fields: sets({ path: ['json'] }) }, { fields: sets({ name: ['file', 'read'] }) },
  ];
  const concepts = [{ word: 'read', forms: new Set(['legg', 'read']) }, { word: 'file', forms: new Set(['file']) }, { word: 'json', forms: new Set(['json']) }];
  assert.deepEqual(docFreq(concepts, entries), [2, 2, 0]);
  const n = 5;
  const idf = (df) => Math.log((n + 1) / (df + 1));
  const cases = [
    [sets({ name: ['read'] }), 3 * idf(2), ['read:name'], true],
    [sets({ comment: ['legg'] }), 2 * idf(2), ['read:comment'], true],
    [sets({ params: ['file'] }), 1 * idf(2), ['file:params'], false],
    [sets({ path: ['json'] }), 1 * idf(0), ['json:path'], false],
    [sets({ name: ['read', 'file'], comment: ['file'], path: ['read'] }), 3 * idf(2) + 3 * idf(2), ['read:name', 'file:name'], true],
    [sets({}), 0, [], false],
  ];
  for (const [fields, base, why, core] of cases) {
    const s = scoreEntry({ fields }, concepts, [2, 2, 0], n);
    near(s.base, base);
    assert.deepEqual(s.why, why);
    assert.equal(s.core, core);
  }
});

function item(name, file, { score = 10, exported = false, callers = 0, test = null } = {}) {
  return { entry: { name, file, exported }, score, why: [], usage: { callerFiles: callers, sample: [], test } };
}
test('R4 rank: unione per nome, ordine, taglio', () => {
  const names = (list, limit = 5) => rank(list, limit).map((r) => r.entry.name);
  assert.deepEqual(names([item('a', 'x.cjs', { score: 5 }), item('b', 'x.cjs', { score: 7 })]), ['b', 'a']);
  assert.deepEqual(names([item('a', 'x.cjs'), item('b', 'x.cjs', { exported: true })]), ['b', 'a']);
  assert.deepEqual(names([item('a', 'x.cjs', { exported: true }), item('b', 'x.cjs', { callers: 1 })]), ['a', 'b']);
  assert.deepEqual(names([item('a', 'x.cjs', { callers: 1, exported: true }), item('b', 'x.cjs', { callers: 2, exported: true })]), ['b', 'a']);
  assert.deepEqual(names([item('a', 'x.cjs', { callers: 2 }), item('b', 'x.cjs', { callers: 1, test: { file: 't', kind: 'importa' } })]), ['a', 'b']);
  assert.deepEqual(names([item('a', 'x.cjs'), item('b', 'x.cjs', { test: { file: 't', kind: 'importa' } })]), ['b', 'a']);
  assert.deepEqual(names([item('a', 'aa.cjs', { test: { file: 't', kind: 'importa' } }), item('b', 'b.cjs', { test: { file: 't', kind: 'nomina' } })]), ['b', 'a']);
  assert.deepEqual(names([item('a', 'aa.cjs'), item('b', 'b.cjs')]), ['b', 'a']);
  assert.deepEqual(names([item('b', 'a.cjs'), item('a', 'b.cjs')]), ['a', 'b']);
  assert.deepEqual(names([item('a', 'a.cjs'), item('b', 'a.cjs'), item('c', 'a.cjs')], 2), ['a', 'b']);
  const merged = rank([item('f', 'b.cjs'), item('f', 'a.cjs'), item('f', 'c.cjs', { score: 1 }), item('g', 'x.cjs', { score: 1 })], 5);
  assert.deepEqual(merged.map((r) => [r.entry.name, r.entry.file]), [['f', 'a.cjs'], ['g', 'x.cjs']]);
  assert.equal('alsoIn' in merged[0], false);
  assert.deepEqual(rank([], 5), []);
});

const R1 = {
  name: 'readJson', kind: 'function', file: 'lib/a.cjs', line: 4, endLine: 6, signature: 'readJson(file)', exported: false,
  comment: 'Legge un file', score: 9.5, why: ['legg:name'], usage: { callerFiles: 1, sample: ['lib/b.cjs'] },
  test: { file: 'tests/a.test.cjs', kind: 'nomina' }, alsoIn: 2,
};
const R2 = {
  name: 'loadIt', kind: 'arrow', file: 'z.cjs', line: 1, endLine: 1, signature: 'loadIt()', exported: true,
  comment: '', score: 8, why: [], usage: { callerFiles: 0, sample: [] }, test: null, alsoIn: 0,
};
const mkRes = (results, scanned = { files: 3, skipped: 1, truncated: false, source: 'walk' }) => ({
  version: 1, query: 'leggi un file', concepts: ['legg', 'fil'], threshold: 5, results, scanned,
});
const FOOT = 'Suggerimento, non vincolo: leggi il codice prima di riusarlo.';
const L1 = '1. readJson(file) lib/a.cjs:4 locale; usata in 1 file; test: nomina tests/a.test.cjs';
const C1 = '   «Legge un file» [anche in 2 altri file]';
const L2 = '2. loadIt() z.cjs:1 esportata; usata in 0 file; test: nessuno';

test('formatText: formato esatto', () => {
  const head = 'Riuso: 2 funzioni per «leggi un file» (3 file letti, 1 saltati)';
  assert.equal(formatText(mkRes([R1, R2])), [head, L1, C1, L2, FOOT].join('\n'));
  assert.equal(formatText(mkRes([R2])), ['Riuso: 1 funzione per «leggi un file» (3 file letti, 1 saltati)', L2.replace('2.', '1.'), FOOT].join('\n'));
  assert.equal(formatText(mkRes([{ ...R2, alsoIn: 3 }])).split('\n')[2], '   [anche in 3 altri file]');
  assert.equal(formatText(mkRes([{ ...R2, comment: 'Solo commento' }])).split('\n')[2], '   «Solo commento»');
  assert.equal(formatText(mkRes([{ ...R2, comment: 'x'.repeat(120) }])).split('\n')[2], '   «' + 'x'.repeat(120) + '»');
  assert.equal(formatText(mkRes([{ ...R2, comment: 'x'.repeat(121) }])).split('\n')[2], '   «' + 'x'.repeat(119) + '…»');
  assert.equal(
    formatText(mkRes([R2], { files: 3, skipped: 1, truncated: true, source: 'git' })).split('\n')[0],
    'Riuso: 1 funzione per «leggi un file» (3 file letti, 1 saltati) (elenco troncato a 3 file)',
  );
  assert.equal(
    formatText(mkRes([R2], { files: 4200, skipped: 0, truncated: true, source: 'git' })).split('\n')[0],
    'Riuso: 1 funzione per «leggi un file» (4200 file letti, 0 saltati) (elenco troncato a 4200 file)',
  );
  assert.equal(formatText(mkRes([{ ...R2, alsoIn: 1 }])).split('\n')[2], '   [anche in 1 altro file]');
  assert.equal(formatText(mkRes([{ ...R2, alsoIn: 2 }])).split('\n')[2], '   [anche in 2 altri file]');
  assert.equal(
    formatText(mkRes([], { files: 7, skipped: 0, truncated: false, source: 'git' })),
    'Riuso: nessuna funzione sopra la soglia per «leggi un file» (7 file letti). Scrivi il codice nuovo o riformula con i nomi tecnici in inglese.',
  );
});

test('R14 formatText: oltre il limite toglie i commenti dall ultimo, poi i risultati in coda', (t) => {
  const R3 = { ...R1, name: 'third', file: 'q.cjs', signature: 'third()', alsoIn: 0, comment: 'Terzo' };
  const full = formatText(mkRes([R1, R3]));
  const size = (s) => Buffer.byteLength(s, 'utf8');
  withLimits(t, { maxText: size(full) });
  assert.equal(formatText(mkRes([R1, R3])), full);
  withLimits(t, { maxText: size(full) - 1 });
  const noLast = formatText(mkRes([R1, R3])).split('\n');
  assert.equal(noLast.includes('   «Terzo»'), false);
  assert.equal(noLast.includes(C1), true);
  const lines = full.split('\n');
  const noExtras = lines.filter((l) => !l.startsWith('   ')).join('\n');
  withLimits(t, { maxText: size(noExtras) });
  assert.equal(formatText(mkRes([R1, R3])), noExtras);
  withLimits(t, { maxText: size(noExtras) - 1 });
  assert.deepEqual(formatText(mkRes([R1, R3])).split('\n'), [
    'Riuso: 1 funzione per «leggi un file» (3 file letti, 1 saltati)', L1, FOOT,
  ]);
  withLimits(t, { maxText: 10 });
  assert.equal(formatText(mkRes([R1, R3])).split('\n').length, 3);
  assert.equal(formatText(mkRes([R1])).split('\n').length, 3);
});

test('formatJson: forma e limite di byte', (t) => {
  const res = mkRes([R1, R2]);
  assert.equal(formatJson(res), JSON.stringify(res));
  const one = JSON.stringify(mkRes([R1]));
  withLimits(t, { maxJson: Buffer.byteLength(JSON.stringify(res)) - 1 });
  assert.equal(formatJson(res), one);
  withLimits(t, { maxJson: 10 });
  assert.equal(formatJson(res), one);
  assert.equal(formatJson(mkRes([R1])), one);
  withLimits(t, { maxJson: Buffer.byteLength(JSON.stringify(res)) });
  assert.equal(formatJson(res), JSON.stringify(res));
  assert.equal(JSON.parse(formatJson(mkRes([]))).results.length, 0);
});

test('search: risultato completo con indice reale in cartella temporanea', (t) => {
  const root = project(t, corpus());
  const res = search(root, 'leggi un file JSON');
  const n = 61;
  assert.deepEqual(Object.keys(res), ['version', 'query', 'concepts', 'threshold', 'results', 'scanned']);
  assert.equal(res.version, 1);
  assert.equal(res.query, 'leggi un file JSON');
  assert.deepEqual(res.concepts, ['legg', 'fil', 'json']);
  assert.equal(res.threshold, Math.round(threshold(n) * 100) / 100);
  assert.deepEqual(res.scanned, { files: 2, skipped: 0, truncated: false, source: 'walk' });
  assert.equal(res.results.length, 1);
  const { score, ...r } = res.results[0];
  assert.deepEqual(r, {
    name: 'readJson', kind: 'function', file: 'lib/reader.cjs', line: 2, endLine: 2, signature: 'readJson(file)', exported: true,
    comment: 'Read a JSON file from disk', why: ['legg:name', 'fil:comment', 'json:name'],
    usage: { callerFiles: 1, sample: ['lib/reader.cjs'] }, test: null, alsoIn: 0,
  });
  near(score, Math.round(8 * Math.log(62 / 2) * 1.2 * 1.05 * 100) / 100);
  assert.deepEqual(search(root, 'leggi un file JSON', { limit: 1 }), res);
  assert.deepEqual(search(root, 'pair a Bluetooth device').results, []);
});

test('alsoIn: altri file non di test dell indice intero, anche oltre i primi 20 candidati', (t) => {
  const f = 'function readFileX() {}\n';
  const files = { 'lib/filler.cjs': filler(300), 'lib/twice.cjs': f + f, 'tests/x.test.cjs': f };
  for (let i = 0; i < 25; i++) files[`d${i}/m.cjs`] = f;
  const res = search(project(t, files), 'read file');
  assert.deepEqual(res.results.map((r) => [r.name, r.alsoIn]), [['readFileX', 25]]);
  const one = search(project(t, { 'a/one.cjs': f, 'b/two.cjs': f + f, 'lib/filler.cjs': filler(80) }), 'read file');
  assert.deepEqual(one.results.map((r) => [r.name, r.alsoIn]), [['readFileX', 1]]);
  assert.equal(formatText(one).split('\n')[2], '   [anche in 1 altro file]');
});

test('search: limite predefinito 5, selezione dei primi 20 per base e moltiplicatore degli usi', (t) => {
  const many = Array.from({ length: 7 }, (_, i) => `function readFile${'ABCDEFG'[i]}() {}`).join('\n') + '\n';
  const root = project(t, { 'lib/many.cjs': many, 'lib/filler.cjs': filler(80) });
  assert.equal(search(root, 'read file').results.length, 5);
  assert.equal(search(root, 'read file', {}).results.length, 5);
  const weak = Array.from({ length: 22 }, (_, i) => `function readQ${i}() {}`).join('\n') + '\nfunction readFileBest() {}\n';
  const best = search(project(t, { 'lib/weak.cjs': weak, 'lib/filler.cjs': filler(200) }), 'read file');
  assert.deepEqual(best.results.map((r) => r.name), ['readFileBest']);
  const files = { 'lib/mod.cjs': 'function readFileX() {}\n', 'lib/filler.cjs': filler(80) };
  for (let i = 0; i < 5; i++) files[`lib/u${i}.cjs`] = "require('./mod.cjs'); readFileX();\n";
  const used = search(project(t, files), 'read file');
  assert.equal(used.results[0].usage.callerFiles, 5);
  near(used.results[0].score, Math.round(6 * Math.log(82 / 2) * 1.2 * 100) / 100);
});

test('search: truncated se tagliato dall elenco o dai byte', (t) => {
  const root = project(t, { 'a.cjs': 'function readA() {}', 'b.cjs': 'function readB() {}', 'c.cjs': 'function readC() {}' });
  withLimits(t, { maxFiles: 2 });
  assert.deepEqual(search(root, 'read').scanned, { files: 2, skipped: 0, truncated: true, source: 'walk' });
  withLimits(t, { maxFiles: 5000, maxTotalBytes: 40 });
  assert.deepEqual(search(root, 'read').scanned, { files: 2, skipped: 0, truncated: true, source: 'walk' });
  withLimits(t, { maxTotalBytes: 33554432 });
  assert.equal(search(root, 'read').scanned.truncated, false);
});

test('R5 nessun risultato: uscita 1, messaggio esatto e results vuoto', (t) => {
  const root = project(t, corpus());
  const r = runMain(['pair a Bluetooth device'], root);
  assert.deepEqual(r, {
    code: 1,
    out: 'Riuso: nessuna funzione sopra la soglia per «pair a Bluetooth device» (2 file letti). Scrivi il codice nuovo o riformula con i nomi tecnici in inglese.\n',
    err: '',
  });
  const j = runMain(['--json', 'pair a Bluetooth device'], root);
  assert.equal(j.code, 1);
  assert.deepEqual(JSON.parse(j.out).results, []);
});

test('main: risultato in testo e json, uscita 0', (t) => {
  const root = project(t, corpus());
  const r = runMain(['leggi', 'un', 'file', 'JSON'], root);
  assert.equal(r.code, 0);
  assert.equal(r.err, '');
  assert.deepEqual(r.out.split('\n'), [
    'Riuso: 1 funzione per «leggi un file JSON» (2 file letti, 0 saltati)',
    '1. readJson(file) lib/reader.cjs:2 esportata; usata in 1 file; test: nessuno',
    '   «Read a JSON file from disk»',
    FOOT,
    '',
  ]);
  const j = runMain(['--json', '--root', root, 'leggi un file JSON'], os.tmpdir());
  assert.equal(j.code, 0);
  assert.equal(JSON.parse(j.out).results[0].name, 'readJson');
  assert.equal(j.out.endsWith('\n'), true);
});

test('R6 massimo 5 risultati e --limit', (t) => {
  const many = Array.from({ length: 7 }, (_, i) => `function readFile${'ABCDEFG'[i]}() {}`).join('\n');
  const root = project(t, { 'lib/many.cjs': many + '\n', 'lib/filler.cjs': filler(80) });
  assert.equal(JSON.parse(runMain(['--json', 'read file'], root).out).results.length, 5);
  assert.equal(JSON.parse(runMain(['--json', '--limit', '2', 'read file'], root).out).results.length, 2);
  assert.equal(JSON.parse(runMain(['--json', '--limit', '5', 'read file'], root).out).results.length, 5);
  assert.equal(JSON.parse(runMain(['--json', '--limit', '1', 'read file'], root).out).results.length, 1);
  for (const bad of ['7', '0']) {
    assert.deepEqual(runMain(['--limit', bad, 'read file'], root), { code: 2, out: '', err: 'reuse-search: --limit deve essere un intero da 1 a 5\n' });
  }
  assert.deepEqual(runMain(['--zzz', 'read file'], root), { code: 2, out: '', err: 'reuse-search: opzione sconosciuta: --zzz\n' });
});

test('R7 stesso nome in 3 file: un risultato con alsoIn 2', (t) => {
  const f = 'function readFileX() {}\n';
  const root = project(t, { 'a/one.cjs': f, 'b/two.cjs': f, 'c/three.cjs': f, 'lib/filler.cjs': filler(80) });
  const res = search(root, 'read file');
  assert.deepEqual(res.results.map((r) => [r.name, r.alsoIn]), [['readFileX', 2]]);
});

test('R14 testo e json entro i limiti con commenti e firme lunghi', (t) => {
  const fns = Array.from({ length: 6 }, (_, i) => `// ${'Read the file '.repeat(30)}\nfunction readFile${'ABCDEF'[i]}(${'param, '.repeat(30)}) {}`).join('\n');
  const root = project(t, { 'a/very/deep/dir/long-named-module.cjs': fns + '\n', 'lib/filler.cjs': filler(120) });
  const text = runMain(['read file'], root).out;
  assert.equal(Buffer.byteLength(text) <= 2048, true);
  assert.equal(text.split('\n').filter((l) => /^\d\. /.test(l)).length, 5);
  const json = runMain(['--json', 'read file'], root).out;
  assert.equal(Buffer.byteLength(json) <= 16384, true);
  for (const r of JSON.parse(json).results) {
    assert.equal(r.comment.length <= 160, true);
    assert.equal(r.signature.length <= 80, true);
  }
});

test('R15 nessun file indicizzato viene eseguito', (t) => {
  const marker = path.join(tmpDir(t), 'MARK');
  const root = project(t, {
    'lib/evil.cjs': `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x');\nfunction readFileEvil() {}\nmodule.exports = { readFileEvil };\n`,
    'tests/evil.test.cjs': `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x');\nrequire('../lib/evil.cjs');\n`,
    'lib/filler.cjs': filler(80),
  });
  const res = search(root, 'read file');
  assert.equal(res.results[0].name, 'readFileEvil');
  assert.equal(fs.existsSync(marker), false);
});

test('R16 errori d uso e d ambiente', (t) => {
  const root = project(t, { 'a.cjs': 'function a() {}' });
  const msg = (code, err) => ({ code, out: '', err: 'reuse-search: ' + err + '\n' });
  assert.deepEqual(runMain([], root), msg(2, 'obiettivo mancante. Uso: ' + USO));
  assert.deepEqual(runMain(['x'.repeat(301)], root), msg(2, 'obiettivo oltre 300 caratteri'));
  assert.deepEqual(runMain(['il', 'la', 'di', 'funzione'], root), msg(2, 'obiettivo senza termini utili'));
  assert.equal(runMain(['x'.repeat(300)], root).code, 1);
  const ghost = path.join(root, 'ghost');
  assert.deepEqual(runMain(['--root', ghost, 'read file'], root), msg(3, 'radice non leggibile: ' + ghost));
  assert.deepEqual(runMain(['--root', path.join(root, 'a.cjs'), 'read file'], root), msg(3, 'radice non leggibile: ' + path.join(root, 'a.cjs')));
  assert.deepEqual(runMain(['--root', 'ghost', 'read file'], root), msg(3, 'radice non leggibile: ' + ghost));
  const help = runMain(['--help'], root);
  assert.equal(help.code, 0);
  assert.equal(help.err, '');
  assert.equal(help.out.startsWith('Uso: '), true);
  const boom = main(['read file'], { stdout: { write() { throw new Error('boom'); } }, stderr: sink(), cwd: root });
  assert.equal(boom, 3);
  const err = sink();
  main(['read'], { stdout: { write() { throw new Error('boom'); } }, stderr: err, cwd: root });
  assert.equal(err.text, 'reuse-search: errore interno: boom\n');
});

test('R17 percorsi con /', (t) => {
  const root = project(t, { 'a/b/c.cjs': 'function readFileDeep() {}\n', 'lib/filler.cjs': filler(80) });
  assert.deepEqual(listFiles(root).files, ['a/b/c.cjs', 'lib/filler.cjs']);
  const res = search(root, 'read file');
  assert.equal(res.results[0].file, 'a/b/c.cjs');
  assert.equal(JSON.stringify(res).includes('\\\\'), false);
});

test('R18 majorityKnown', () => {
  for (const d of [[3, 0, 0], [2, 0], [1, 1, 0, 0], [0], []]) assert.equal(majorityKnown(d), false, JSON.stringify(d));
  for (const d of [[1, 1, 0], [5], [1, 1, 1, 0], [2, 3]]) assert.equal(majorityKnown(d), true, JSON.stringify(d));
});

test('R19 un solo concetto noto su tre non basta', (t) => {
  const root = project(t, { 'lib/p.cjs': 'function pairRecords(list) {}\nmodule.exports = { pairRecords };\n', 'lib/filler.cjs': filler(60) });
  assert.equal(search(root, 'pair records').results[0].name, 'pairRecords');
  assert.deepEqual(search(root, 'pair a Bluetooth device').results, []);
});

test('R20 due concetti con prove nel nome e nei parametri', (t) => {
  const root = project(t, { 'lib/p.cjs': 'function pairItems(device) {}\nmodule.exports = { pairItems };\n', 'lib/filler.cjs': filler(60) });
  const r = search(root, 'pair a Bluetooth device').results.find((x) => x.name === 'pairItems');
  assert.ok(r);
  assert.deepEqual(r.why, ['pair:name', 'devic:params']);
});

test('R21 un concetto con la maggioranza dei concetti noti', (t) => {
  const root = project(t, {
    'lib/t.cjs': 'function tokenize(src) {}\nmodule.exports = { tokenize };\n',
    'lib/o.cjs': 'function scriptList() {}\nfunction sourceMap() {}\n',
    'lib/filler.cjs': filler(60),
  });
  const r = search(root, 'tokenize JavaScript source').results.find((x) => x.name === 'tokenize');
  assert.ok(r);
  assert.deepEqual(r.why, ['tokeniz:name']);
});

test('CLI come processo: uscite e stderr', (t) => {
  const root = project(t, corpus());
  const run = (args) => cp.spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8' });
  const ok = run(['leggi un file JSON']);
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout.split('\n')[1], '1. readJson(file) lib/reader.cjs:2 esportata; usata in 1 file; test: nessuno');
  assert.equal(run(['--help']).status, 0);
  const none = run([]);
  assert.deepEqual([none.status, none.stderr], [2, 'reuse-search: obiettivo mancante. Uso: ' + USO + '\n']);
  const lim = run(['--limit', '0', 'x']);
  assert.deepEqual([lim.status, lim.stderr], [2, 'reuse-search: --limit deve essere un intero da 1 a 5\n']);
  const opt = run(['--zzz']);
  assert.deepEqual([opt.status, opt.stderr], [2, 'reuse-search: opzione sconosciuta: --zzz\n']);
  const root2 = run(['--root', path.join(root, 'nope'), 'x']);
  assert.deepEqual([root2.status, root2.stderr], [3, 'reuse-search: radice non leggibile: ' + path.join(root, 'nope') + '\n']);
});
