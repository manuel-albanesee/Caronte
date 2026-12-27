'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');
const { writeLint, checkOutput } = require('./helpers/lint-fixture.cjs');

// Unico punto di creazione delle cartelle temporanee: tutte vengono rimosse a fine esecuzione.
const TMP_DIRS = [];
function mkTmp(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  TMP_DIRS.push(dir);
  return dir;
}
test.after(() => {
  for (const dir of TMP_DIRS) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const DIR = '.icm/r/02';
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function put(root, rel, text) {
  fs.mkdirSync(path.dirname(path.resolve(root, rel)), { recursive: true });
  fs.writeFileSync(path.resolve(root, rel), text);
}

const read = (root, rel) => fs.readFileSync(path.resolve(root, rel));

const BASE_A = [
  "'use strict';",
  'function oldFn() {',
  '  return 1;',
  '}',
  '',
  'function target() {',
  '  return 1;',
  '}',
  '',
  'function outer() {',
  '  function inner() {',
  '    return 1;',
  '  }',
  '  return inner();',
  '}',
  '',
].join('\n');

const lines = (text) => text.split('\n');
const withLines = (text, edits) => lines(text).map((l, i) => edits[i + 1] ?? l).join('\n');
const NEW_A = withLines(BASE_A, { 7: '  return 2;', 12: '    return 2;' });
const B_SRC = "'use strict';\nfunction b() {\n  return 1;\n}\n";
const OUTPUTS = ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs', '.icm/r/02/output/note.md'];

// Esegue davvero solo i test (process.execPath): negli altri casi usa git vero.
const fakeSpawn = (status = 0) => (cmd, args, opts) => (cmd === process.execPath ? { status } : spawnSync(cmd, args, opts));

function makeRepo(outputs = OUTPUTS) {
  const root = mkTmp('qr-');
  git(root, 'init', '-q');
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '02', contract: `${DIR}/CONTEXT.md`, inputs: [], outputs }] }));
  put(root, 'src/a.cjs', BASE_A);
  put(root, 'tests/a.test.cjs', "'use strict';\n");
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  put(root, 'src/a.cjs', NEW_A);
  put(root, 'src/b.cjs', B_SRC);
  put(root, 'tests/a.test.cjs', "'use strict';\nrequire('node:test')('ok', () => {});\n");
  put(root, '.icm/r/02/output/note.md', 'nota\n');
  return root;
}

const CRAP = [
  { file: 'src/a.cjs', name: 'oldFn', line: 2, endLine: 4, crap: 15 },
  { file: 'src/a.cjs', name: 'target', line: 6, endLine: 8, crap: 9 },
  { file: 'src/a.cjs', name: 'outer', line: 10, endLine: 15, crap: 20 },
  { file: 'src/a.cjs', name: 'inner', line: 11, endLine: 13, crap: 9 },
  { file: 'src/b.cjs', name: 'b', line: 2, endLine: 4, crap: 9 },
];

// Scrive log e quality.json coerenti con lo stato corrente dei file.
function writeReceipt(root, mutate = () => {}, dir = DIR) {
  put(root, `${dir}/output/logs/crapper.log`, 'crapper\n');
  put(root, `${dir}/output/logs/mutator.log`, 'mutator\n');
  put(root, `${dir}/output/logs/lcov.info`, 'SF:src/a.cjs\nend_of_record\nSF:src/b.cjs\nend_of_record\n');
  const logSha = (n) => sha(read(root, `${dir}/output/logs/${n}`));
  const q = {
    version: 1,
    testCommand: 'node --test tests/a.test.cjs',
    files: ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'].map((p) => ({ path: p, sha256: qr.sha256Text(read(root, p)) })),
    coverage: { log: `${dir}/output/logs/lcov.info`, sha256: logSha('lcov.info') },
    tools: {
      crapper: { exit: 0, log: `${dir}/output/logs/crapper.log`, logSha256: logSha('crapper.log') },
      mutator: { exit: 0, log: `${dir}/output/logs/mutator.log`, logSha256: logSha('mutator.log') },
    },
    crap: CRAP.map((c) => ({ ...c })),
    survivors: [],
    uncovered: [],
  };
  mutate(q);
  put(root, `${dir}/output/quality.json`, JSON.stringify(q));
  return q;
}

function ready(mutate, reviewOpts = {}) {
  const root = makeRepo();
  const rev = qr.review(root, DIR, { spawn: fakeSpawn(), ...reviewOpts });
  const q = writeReceipt(root, mutate);
  return { root, rev, q };
}

const verdict = (root, tests = ['tests/a.test.cjs'], status = 0) => qr.check(root, DIR, tests, { spawn: fakeSpawn(status) });

test('check accetta una ricevuta coerente', () => {
  const { root } = ready();
  const r = verdict(root);
  assert.deepEqual(r, { ok: true, reasons: [] });
});

test('review scrive review.json con commit, file ordinati, intervalli e digest', () => {
  const root = makeRepo();
  const d = qr.review(root, DIR, { spawn: fakeSpawn() });
  const onDisk = JSON.parse(read(root, `${DIR}/output/review.json`));
  assert.deepEqual(onDisk, d);
  assert.equal(d.version, 1);
  assert.equal(d.stage, '02');
  assert.match(d.baseCommit, /^[0-9a-f]{40}$/);
  assert.equal(d.baseCommit, git(root, 'rev-parse', 'HEAD'));
  assert.deepEqual(d.files.map((f) => f.path), ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs']);
  assert.deepEqual(d.files[0].ranges, [[7, 7], [12, 12]]);
  assert.equal(d.files[1].ranges, 'new');
  assert.deepEqual(d.files[2].ranges, [[2, 2]]);
  assert.equal(d.files[0].sha256, qr.sha256Text(read(root, 'src/a.cjs')));
  assert.equal(d.diffSha256, sha(JSON.stringify(d.files.map((f) => ({ path: f.path, ranges: f.ranges })))));
  assert.deepEqual(d.equivalent, []);
  assert.ok(!Number.isNaN(Date.parse(d.reviewedAt)));
  assert.equal(fs.readdirSync(path.join(root, DIR, 'output')).some((n) => n.includes('.tmp-')), false);
});

test('review con --base usa il commit indicato e rifiuta un riferimento inesistente', () => {
  const root = makeRepo();
  const first = git(root, 'rev-parse', 'HEAD');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'lavoro');
  const d = qr.review(root, DIR, { base: first, spawn: fakeSpawn() });
  assert.equal(d.baseCommit, first);
  assert.deepEqual(d.files[0].ranges, [[7, 7], [12, 12]]);
  assert.throws(() => qr.review(root, DIR, { base: 'non-esiste' }), /commit base non valido: non-esiste/);
});

test('check respinge un file modificato dopo la ricevuta', () => {
  const { root } = ready();
  put(root, 'src/a.cjs', `${NEW_A}// extra\n`);
  const r = verdict(root);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes('sha256 di src/a.cjs diverso da quello in quality.json'));
  assert.ok(r.reasons.includes('sha256 di src/a.cjs diverso da quello in review.json'));
  assert.ok(r.reasons.includes('intervalli cambiati di src/a.cjs diversi da review.json'));
});

test('check ignora le sole differenze di fine riga', () => {
  const { root } = ready();
  put(root, 'src/a.cjs', NEW_A.replace(/\n/g, '\r\n'));
  assert.equal(verdict(root).ok, true);
  assert.equal(qr.sha256Text(Buffer.from('a\r\nb')), qr.sha256Text(Buffer.from('a\nb')));
  assert.notEqual(qr.sha256Text(Buffer.from('a\nb')), qr.sha256Text(Buffer.from('a\nc')));
});

test('check respinge un output assente da quality.json', () => {
  const { root } = ready((q) => { q.files = q.files.filter((f) => f.path !== 'src/b.cjs'); });
  const r = verdict(root);
  assert.deepEqual(r.reasons, ['src/b.cjs assente da quality.json']);
});

test('check respinge un testCommand senza il test richiesto o non valido', () => {
  const missing = ready((q) => { q.testCommand = 'node --test tests/altro.test.cjs'; });
  assert.deepEqual(verdict(missing.root).reasons, ['test non presente nel testCommand: tests/a.test.cjs']);
  const bad = ready((q) => { q.testCommand = 'npm test tests/a.test.cjs'; });
  assert.deepEqual(verdict(bad.root).reasons, ['testCommand non valido: npm test tests/a.test.cjs']);
  const absent = ready((q) => { delete q.testCommand; });
  assert.deepEqual(verdict(absent.root).reasons, ['testCommand non valido: undefined']);
});

test('check riesegue i test e riporta il fallimento', () => {
  const { root } = ready();
  assert.deepEqual(verdict(root, ['tests/a.test.cjs'], 1).reasons, ['node --test fallito (exit 1)']);
});

test('check esegue davvero node --test sul file indicato', () => {
  const { root } = ready();
  put(root, 'tests/a.test.cjs', "'use strict';\nrequire('node:test')('ok', () => {});\n");
  const calls = [];
  const spawn = (cmd, args, opts) => {
    if (cmd === process.execPath) calls.push({ args, cwd: opts.cwd });
    return fakeSpawn()(cmd, args, opts);
  };
  assert.equal(qr.check(root, DIR, ['tests/a.test.cjs'], { spawn }).ok, true);
  assert.deepEqual(calls, [{ args: ['--test', 'tests/a.test.cjs'], cwd: root }]);
  // senza spawn iniettato lancia il runner vero
  assert.equal(qr.check(root, DIR, ['tests/a.test.cjs']).reasons.some((r) => r.startsWith('node --test fallito')), false);
});

test('check respinge log con sha256 diverso o mancante', () => {
  const { root } = ready();
  put(root, `${DIR}/output/logs/mutator.log`, 'alterato\n');
  fs.rmSync(path.join(root, DIR, 'output/logs/lcov.info'));
  const r = verdict(root);
  assert.ok(r.reasons.includes('mutator: sha256 del log diverso dalla ricevuta'));
  assert.ok(r.reasons.includes('coverage: log mancante'));
  assert.ok(r.reasons.includes('src/a.cjs assente dalla copertura lcov'));
  fs.rmSync(path.join(root, DIR, 'output/logs/crapper.log'));
  assert.ok(verdict(root).reasons.includes('crapper: log mancante'));
});

test('check respinge un file sorgente assente da lcov e accetta separatori Windows', () => {
  const { root } = ready();
  const lcov = 'SF:C:\\w\\src\\a.cjs\nend_of_record\n';
  put(root, `${DIR}/output/logs/lcov.info`, lcov);
  const q = JSON.parse(read(root, `${DIR}/output/quality.json`));
  q.coverage.sha256 = sha(lcov);
  put(root, `${DIR}/output/quality.json`, JSON.stringify(q));
  assert.deepEqual(verdict(root).reasons, ['src/b.cjs assente dalla copertura lcov']);
});

test('check richiede exit numerico e controlla il log del dryer se presente', () => {
  const noExit = ready((q) => { q.tools.mutator.exit = '0'; });
  assert.deepEqual(verdict(noExit.root).reasons, ['mutator: exit mancante o non numerico']);
  const noTool = ready((q) => { delete q.tools.crapper; });
  assert.deepEqual(verdict(noTool.root).reasons, ['crapper: exit mancante o non numerico']);
  const dryer = ready((q) => { q.tools.dryer = { exit: 0, log: `${DIR}/output/logs/dryer.log`, logSha256: 'x' }; });
  assert.deepEqual(verdict(dryer.root).reasons, ['dryer: log mancante']);
  put(dryer.root, `${DIR}/output/logs/dryer.log`, 'd\n');
  assert.deepEqual(verdict(dryer.root).reasons, ['dryer: sha256 del log diverso dalla ricevuta']);
});

test('CRAP: soglia 10 esclusa sulle funzioni toccate e voce piu interna', () => {
  const nine = ready((q) => { q.crap[1].crap = 9.99; });
  assert.equal(verdict(nine.root).ok, true);
  const ten = ready((q) => { q.crap[1].crap = 10; });
  assert.deepEqual(verdict(ten.root).reasons, ['src/a.cjs: target ha CRAP 10 (limite 10)']);
  // inner e' la voce piu' interna della riga 12: outer (20) e oldFn (15) non toccate non contano
  const inner = ready((q) => { q.crap[3].crap = 11; });
  assert.deepEqual(verdict(inner.root).reasons, ['src/a.cjs: inner ha CRAP 11 (limite 10)']);
});

test('CRAP: un file nuovo e tutte le sue voci sono toccate; voce senza riga conta', () => {
  const fresh = ready((q) => { q.crap[4].crap = 12; });
  assert.deepEqual(verdict(fresh.root).reasons, ['src/b.cjs: b ha CRAP 12 (limite 10)']);
  const noLine = ready((q) => { q.crap[0].line = null; q.crap[0].endLine = null; });
  assert.deepEqual(verdict(noLine.root).reasons, ['src/a.cjs: oldFn ha CRAP 15 (limite 10)']);
  const none = ready((q) => { q.crap = q.crap.filter((c) => c.file !== 'src/b.cjs'); });
  assert.deepEqual(verdict(none.root).reasons, ['src/b.cjs: nessuna voce CRAP']);
});

test('CRAP: un intervallo fuori da ogni voce tocca le voci che lo intersecano', () => {
  const root = makeRepo();
  put(root, 'src/a.cjs', withLines(BASE_A, { 4: '} // c', 5: '// x', 6: 'function target() { // c' }));
  qr.review(root, DIR, { spawn: fakeSpawn() });
  writeReceipt(root, (q) => { q.crap = CRAP.map((c) => ({ ...c, crap: 1 })); q.crap[1].crap = 30; });
  assert.ok(verdict(root).reasons.some((r) => r.includes('target ha CRAP 30')));
});

function reviewed(edits, crapFor) {
  const root = makeRepo();
  put(root, 'src/a.cjs', withLines(BASE_A, edits));
  qr.review(root, DIR, { spawn: fakeSpawn() });
  writeReceipt(root, (q) => { q.crap = crapFor(); });
  return root;
}
const entry = (name, line, endLine, crap) => ({ file: 'src/a.cjs', name, line, endLine, crap });
const newB = () => ({ ...CRAP[4] });

test('CRAP: tra voci che contengono l intervallo vale la piu stretta, a parita la prima', () => {
  const wide = ready((q) => { q.crap = [entry('wide', 1, 10, 20), entry('narrow', 6, 9, 15), newB()]; });
  assert.deepEqual(verdict(wide.root).reasons, ['src/a.cjs: narrow ha CRAP 15 (limite 10)']);
  const tie = ready((q) => { q.crap = [entry('first', 6, 8, 30), entry('second', 6, 8, 1), entry('inner', 11, 13, 1), newB()]; });
  assert.deepEqual(verdict(tie.root).reasons, ['src/a.cjs: first ha CRAP 30 (limite 10)']);
});

test('CRAP: una voce che coincide con i bordi dell intervallo lo contiene', () => {
  // intervallo [2,4] uguale a oldFn: la voce annidata hh (3-3) non e' la piu' interna che lo contiene
  const root = reviewed({ 2: 'function oldFn() { // c', 3: '  return 5;', 4: '} // c' },
    () => [entry('oldFn', 2, 4, 1), entry('hh', 3, 3, 20), entry('target', 6, 8, 1), entry('outer', 10, 15, 1), entry('inner', 11, 13, 1), newB()]);
  assert.deepEqual(verdict(root).reasons, []);
});

test('CRAP: intervallo fuori da ogni voce, conta solo chi lo interseca (bordo incluso)', () => {
  // intervallo [4,6]: oldFn (2-4) tocca il bordo, target (6-8) pure, outer e inner sono lontani
  const root = reviewed({ 4: '} // c', 5: '// x', 6: 'function target() { // c' },
    () => [entry('oldFn', 2, 4, 30), entry('target', 6, 8, 30), entry('outer', 10, 15, 30), entry('inner', 11, 13, 30), newB()]);
  assert.deepEqual(verdict(root).reasons, ['src/a.cjs: oldFn ha CRAP 30 (limite 10)', 'src/a.cjs: target ha CRAP 30 (limite 10)']);
});

test('changedRanges: maxBuffer dei comandi git e pulizia della cartella temporanea', () => {
  const root = mkTmp('qr-');
  git(root, 'init', '-q');
  put(root, 'f.txt', 'a\nb\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD');
  put(root, 'f.txt', 'a\nc\n');
  const calls = [];
  const spy = (removeFirst) => (cmd, args, opts) => {
    const r = spawnSync(cmd, args, opts);
    const dir = args[0] === 'diff' ? path.dirname(args[5]) : null;
    calls.push({ args, opts, dir });
    if (dir && removeFirst) fs.rmSync(dir, { recursive: true, force: true });
    return r;
  };
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt', spy(false)), [[2, 2]]);
  assert.equal(calls.length, 2);
  for (const c of calls) assert.equal(c.opts.maxBuffer, 1 << 28);
  assert.equal(fs.existsSync(calls[1].dir), false);
  // la cartella sparita da sola non deve far fallire la pulizia
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt', spy(true)), [[2, 2]]);
});

test('sopravvissuti: toccati richiedono motivazione, non toccati sono ignorati', () => {
  const survivor = (id, line, endLine) => ({ id, file: 'src/a.cjs', form: 'defn/x', start: 1, end: 2, line, endLine });
  const touched = ready((q) => { q.survivors = [survivor('aaaaaaaaaaaa', 6, 8), survivor('bbbbbbbbbbbb', 2, 4)]; });
  assert.deepEqual(verdict(touched.root).reasons, ['sopravvissuto aaaaaaaaaaaa (defn/x) in src/a.cjs senza motivazione']);
  const motivated = ready((q) => { q.survivors = [survivor('aaaaaaaaaaaa', 6, 8)]; },
    { equivalent: [{ id: 'aaaaaaaaaaaa', reason: 'equivalente per costruzione' }] });
  assert.equal(verdict(motivated.root).ok, true);
  // una funzione che racchiude quella modificata (outer 10-15) non conta, quella interna si
  const nested = ready((q) => { q.survivors = [survivor('cccccccccccc', 10, 15), survivor('dddddddddddd', 11, 13)]; });
  assert.deepEqual(verdict(nested.root).reasons, ['sopravvissuto dddddddddddd (defn/x) in src/a.cjs senza motivazione']);
  const noMatch = ready((q) => { q.survivors = [survivor('cccccccccccc', 6, 9), survivor('dddddddddddd', 7, 8)]; });
  assert.equal(verdict(noMatch.root).ok, true);
  const outside = ready((q) => { q.survivors = [survivor('eeeeeeeeeeee', 9, 9), survivor('ffffffffffff', 5, 6)]; });
  assert.equal(verdict(outside.root).ok, true);
  const noLine = ready((q) => { q.survivors = [{ id: 'abababababab', file: 'src/a.cjs', form: 'defn/x' }]; });
  assert.equal(verdict(noLine.root).reasons.length, 1);
  const inNew = ready((q) => { q.survivors = [survivor('121212121212', 100, 101)]; q.survivors[0].file = 'src/b.cjs'; });
  assert.equal(verdict(inNew.root).reasons.length, 1);
});

test('non coperti: conta solo count > 0 e il mancante del mutator e sempre un rifiuto', () => {
  const unc = (count) => ({ id: '999999999999', file: 'src/a.cjs', form: 'defn/c', line: 6, endLine: 8, count });
  const hit = ready((q) => { q.uncovered = [unc(1)]; });
  assert.deepEqual(verdict(hit.root).reasons, ['sito non coperto 999999999999 (defn/c) in src/a.cjs senza motivazione']);
  const zero = ready((q) => { q.uncovered = [unc(0)]; });
  assert.equal(verdict(zero.root).ok, true);
  const missing = ready((q) => { q.survivors = [{ id: 'missing', file: 'src/a.cjs', form: null }]; });
  assert.deepEqual(verdict(missing.root).reasons, ['src/a.cjs: nessun risultato del mutator recente']);
});

test('check respinge intervalli diversi e righe non cambiate', () => {
  const { root } = ready();
  const rev = JSON.parse(read(root, `${DIR}/output/review.json`));
  rev.files[0].ranges = [[7, 7]];
  put(root, `${DIR}/output/review.json`, JSON.stringify(rev));
  assert.ok(verdict(root).reasons.includes('intervalli cambiati di src/a.cjs diversi da review.json'));
  const reverted = makeRepo();
  put(reverted, 'src/a.cjs', BASE_A);
  qr.review(reverted, DIR, { spawn: fakeSpawn() });
  writeReceipt(reverted);
  assert.deepEqual(verdict(reverted).reasons, ['nessuna riga cambiata in src/a.cjs']);
});

test('check respinge ricevute mancanti o fase non risolvibile', () => {
  const root = makeRepo();
  assert.deepEqual(verdict(root).reasons, [
    `quality.json mancante o non valido in ${DIR}/output`,
    `review.json mancante o non valido in ${DIR}/output`,
  ]);
  qr.review(root, DIR, { spawn: fakeSpawn() });
  assert.deepEqual(verdict(root).reasons, [`quality.json mancante o non valido in ${DIR}/output`]);
  writeReceipt(root);
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [] }));
  assert.match(verdict(root).reasons[0], /^fase non risolvibile da run\.json: fase non trovata/);
  fs.rmSync(path.join(root, '.icm/r/run.json'));
  assert.match(verdict(root).reasons[0], /^fase non risolvibile/);
  put(root, `${DIR}/output/quality.json`, '{rotto');
  assert.match(verdict(root).reasons[0], /quality\.json mancante/);
  const broken = ready((q) => { delete q.coverage; });
  const r = verdict(broken.root);
  assert.equal(r.ok, false);
  assert.match(r.reasons[0], /^ricevuta non valida:/);
});

test('stageOf normalizza i separatori e codeOutputs filtra .icm e estensioni', () => {
  const root = makeRepo();
  assert.equal(qr.stageOf(root, '.icm\\r\\02\\').id, '02');
  assert.throws(() => qr.stageOf(root, '.icm/r/99'), /fase non trovata in run\.json per \.icm\/r\/99/);
  assert.deepEqual(qr.codeOutputs({ outputs: ['a.cjs', 'b.md', '.icm/x/c.cjs', '.icm\\x\\d.cjs', 'e.py', 'f.json', 'g.TS'] }), ['a.cjs', 'e.py']);
  assert.equal(qr.SUPPORTED.has('.go'), true);
  assert.equal(qr.TEST_PATTERN.test('tests/x.cjs'), true);
  assert.equal(qr.TEST_PATTERN.test('src/x.cjs'), false);
});

test('changedRanges: cancellazione, aggiunta in coda, solo fine riga, file non tracciato', () => {
  const root = mkTmp('qr-');
  git(root, 'init', '-q');
  put(root, 'f.txt', 'a\nb\nc\nd\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD');
  put(root, 'f.txt', 'a\nd\n');
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt'), [[1, 2]]);
  put(root, 'f.txt', 'a\nb\nc\nd\ne\nf\n');
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt'), [[5, 6]]);
  put(root, 'f.txt', 'a\nb\nX\nd\n');
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt'), [[3, 3]]);
  put(root, 'f.txt', 'a\r\nb\r\nc\r\nd\r\n');
  assert.deepEqual(qr.changedRanges(root, base, 'f.txt'), []);
  put(root, 'nuovo.txt', 'x\n');
  assert.equal(qr.changedRanges(root, base, 'nuovo.txt'), 'new');
});

test('main: codici di uscita e messaggi', () => {
  const root = makeRepo();
  const run = (argv, deps = { spawn: fakeSpawn() }) => {
    const out = [];
    const err = [];
    const status = qr.main(argv, { CLAUDE_PROJECT_DIR: root }, (s) => out.push(s), (s) => err.push(s), deps);
    return { status, out, err };
  };
  const bad = run(['boh']);
  assert.equal(bad.status, 2);
  assert.match(bad.err[0], /^Uso: /);
  assert.equal(run([]).status, 2);
  assert.equal(run(['review']).status, 2);
  const shortEq = run(['review', DIR, '--equivalent', 'aaaaaaaaaaaa:corto']);
  assert.equal(shortEq.status, 2);
  assert.match(shortEq.err[0], /^errore: --equivalent richiede/);
  assert.equal(run(['review', DIR, '--equivalent', 'XYZ:motivo abbastanza lungo']).status, 2);
  assert.equal(run(['review', DIR, '--equivalent', 'aaaaaaaaaaaaa:motivo abbastanza lungo']).status, 2);
  assert.equal(run(['check', DIR, '--tests']).status, 2);
  assert.equal(run(['check', DIR, 'x', 'tests/a.test.cjs']).status, 2);
  const missing = run(['review', '.icm/r/99']);
  assert.equal(missing.status, 1);
  assert.match(missing.err[0], /^errore: fase non trovata/);
  const rev = run(['review', DIR, '--equivalent', 'abcdef012345:motivo abbastanza lungo']);
  assert.deepEqual(rev, { status: 0, out: [`review: ${DIR}/output/review.json`], err: [] });
  assert.deepEqual(JSON.parse(read(root, `${DIR}/output/review.json`)).equivalent, [{ id: 'abcdef012345', reason: 'motivo abbastanza lungo' }]);
  assert.equal(run(['review', `${DIR}/`, '--base', 'HEAD']).out[0], `review: ${DIR}/output/review.json`);
  const rejected = run(['check', DIR, '--tests', 'tests/a.test.cjs']);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.out[0], `RIFIUTO: quality.json mancante o non valido in ${DIR}/output`);
  writeReceipt(root);
  assert.deepEqual(run(['check', DIR, '--tests', 'tests/a.test.cjs']), { status: 0, out: [`OK ${DIR}`], err: [] });
});

test('main usa la directory corrente quando CLAUDE_PROJECT_DIR manca', () => {
  const root = makeRepo();
  const prev = process.cwd();
  process.chdir(root);
  try {
    const out = [];
    assert.equal(qr.main(['review', DIR], {}, (s) => out.push(s), () => {}, { spawn: fakeSpawn() }), 0);
    assert.equal(out.length, 1);
  } finally {
    process.chdir(prev);
  }
});

test('check con un test che fallisce davvero respinge la ricevuta', () => {
  const { root } = ready();
  put(root, 'tests/bad.test.cjs', "require('node:test')('ko', () => { throw new Error('no'); });\n");
  const r = qr.check(root, DIR, ['tests/bad.test.cjs']);
  assert.ok(r.reasons.some((x) => /^node --test fallito \(exit [1-9]/.test(x)));
});

// ---- modalita' piano e base light ----
const PLAN_ID = '3a785cd4-07aa-43da-a181-51eec3719381';
const OTHER_ID = '11111111-2222-3333-4444-555555555555';

const workOf = (root, id = PLAN_ID) => path.join(root, '.git', 'claude-routing-work', id);
const planOut = (root, id = PLAN_ID) => path.join(workOf(root, id), 'quality', 'output');

function writePlan(root, over = {}, id = PLAN_ID) {
  const plan = {
    id,
    files: ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs', '.icm/r/02/output/note.md', 'README.md'],
    tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }],
    baseline: git(root, 'rev-parse', 'HEAD^{tree}'),
    ...over,
  };
  put(root, path.join(workOf(root, id), 'plan.json'), JSON.stringify(plan));
  return plan;
}

function planReady(over, mutate) {
  const root = makeRepo();
  writePlan(root, over);
  const rev = qr.review(root, null, { plan: PLAN_ID, spawn: fakeSpawn() });
  writeReceipt(root, mutate, path.dirname(planOut(root)));
  return { root, rev };
}

const runMain = (root, argv, deps = { spawn: fakeSpawn() }) => {
  const out = [];
  const err = [];
  const status = qr.main(argv, { CLAUDE_PROJECT_DIR: root }, (s) => out.push(s), (s) => err.push(s), deps);
  return { status, out, err, text: [...out, ...err].join('\n') };
};

test('review --plan scrive review.json solo nella cartella del piano, sul codice con righe cambiate', () => {
  const root = makeRepo();
  writePlan(root);
  const r = runMain(root, ['review', '--plan', PLAN_ID]);
  const file = path.join(planOut(root), 'review.json');
  assert.deepEqual(r, { status: 0, out: [`review: ${file}`], err: [], text: `review: ${file}` });
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.stage, PLAN_ID);
  assert.equal(data.baseCommit, git(root, 'rev-parse', 'HEAD^{tree}'));
  assert.deepEqual(data.files.map((f) => f.path), ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs']);
  assert.deepEqual(data.files[0].ranges, [[7, 7], [12, 12]]);
  assert.equal(data.files[1].ranges, 'new');
  assert.deepEqual(fs.readdirSync(workOf(root)).sort(), ['plan.json', 'quality']);
  assert.deepEqual(fs.readdirSync(planOut(root)), ['review.json']);
  assert.equal(fs.existsSync(path.join(root, DIR, 'output', 'review.json')), false);
});

test('check --plan accetta la ricevuta e ricava i test dal piano', () => {
  const { root } = planReady();
  assert.deepEqual(runMain(root, ['check', '--plan', PLAN_ID]), { status: 0, out: [`OK piano ${PLAN_ID}`], err: [], text: `OK piano ${PLAN_ID}` });
  assert.deepEqual(qr.check(root, null, undefined, { plan: PLAN_ID, spawn: fakeSpawn() }), { ok: true, reasons: [] });
});

test('check --plan esegue davvero i test del piano e riporta il fallimento', () => {
  const { root } = planReady();
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID], { spawn: fakeSpawn(1) }).status, 1);
  assert.match(runMain(root, ['check', '--plan', PLAN_ID], { spawn: fakeSpawn(1) }).text, /node --test fallito \(exit 1\)/);
});

test('check --plan: --tests uguale o sottoinsieme del piano, altrimenti tests fuori piano', () => {
  const two = [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }, { runner: 'node', file: 'tests/b.test.cjs', because: 'y' }];
  const { root } = planReady({ tests: two }, (q) => { q.testCommand = 'node --test tests/a.test.cjs tests/b.test.cjs'; });
  put(root, 'tests/b.test.cjs', "'use strict';\n");
  const spawn = { spawn: fakeSpawn() };
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID, '--tests', 'tests/a.test.cjs'], spawn).status, 0);
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID, '--tests', 'tests/b.test.cjs', 'tests/a.test.cjs'], spawn).status, 0);
  const out = runMain(root, ['check', '--plan', PLAN_ID, '--tests', 'tests/a.test.cjs', 'tests/c.test.cjs'], spawn);
  assert.equal(out.status, 1);
  assert.match(out.text, /tests fuori piano: tests\/c\.test\.cjs/);
  assert.doesNotMatch(out.text, /tests fuori piano: .*tests\/a\.test/);
});

test('check --plan: contano solo i test con ricevuta (node, pytest) e senza test con ricevuta il piano e respinto', () => {
  const { root } = planReady({ tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }, { runner: 'dotnet', file: 'tests/a.csproj', because: 'y' }] });
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID, '--tests', 'tests/a.csproj']).status, 1);
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID]).status, 0);
  writePlan(root, { tests: [{ runner: 'dotnet', file: 'tests/a.csproj', because: 'y' }] });
  const none = runMain(root, ['check', '--plan', PLAN_ID]);
  assert.equal(none.status, 1);
  assert.match(none.text, /nessun test con ricevuta di qualità nel piano/);
  writePlan(root, { tests: undefined });
  assert.match(runMain(root, ['check', '--plan', PLAN_ID]).text, /nessun test con ricevuta di qualità nel piano/);
  writePlan(root, { tests: [{ runner: 'pytest', file: 'tests/t.py', because: 'y' }] });
  assert.doesNotMatch(runMain(root, ['check', '--plan', PLAN_ID]).text, /nessun test con ricevuta di qualità nel piano/);
});

test('check --plan: piano inesistente, id non valido, quality.json o review.json mancanti', () => {
  const { root } = planReady();
  const absent = runMain(root, ['check', '--plan', OTHER_ID]);
  assert.equal(absent.status, 1);
  assert.match(absent.text, /piano non trovato o non leggibile: 11111111/);
  assert.match(runMain(root, ['check', '--plan', '../x']).text, /ID non valido: \.\.\/x/);
  fs.rmSync(path.join(planOut(root), 'quality.json'));
  const noQuality = runMain(root, ['check', '--plan', PLAN_ID]);
  assert.equal(noQuality.status, 1);
  assert.equal(noQuality.out[0], `RIFIUTO: quality.json mancante o non valido in ${planOut(root)}`);
  fs.rmSync(path.join(planOut(root), 'review.json'));
  assert.match(runMain(root, ['check', '--plan', PLAN_ID]).text, /RIFIUTO: quality\.json mancante.*\nRIFIUTO: review\.json mancante/);
});

test('check --plan: test fuori dal testCommand, mutanti e CRAP', () => {
  const notInCmd = planReady({}, (q) => { q.testCommand = 'node --test tests/altro.test.cjs'; });
  assert.match(runMain(notInCmd.root, ['check', '--plan', PLAN_ID]).text, /test non presente nel testCommand: tests\/a\.test\.cjs/);

  const survivor = planReady({}, (q) => { q.survivors = [{ id: 'abcdef012345', file: 'src/a.cjs', form: 'defn/x', line: 6, endLine: 8 }]; });
  assert.match(runMain(survivor.root, ['check', '--plan', PLAN_ID]).text, /sopravvissuto abcdef012345 .* in src\/a\.cjs senza motivazione/);

  const crap = planReady({}, (q) => { q.crap[1].crap = 10; });
  const bad = runMain(crap.root, ['check', '--plan', PLAN_ID]);
  assert.equal(bad.status, 1);
  assert.match(bad.text, /src\/a\.cjs: target ha CRAP 10 \(limite 10\)/);
});

test('check --plan respinge un baseline non valida e un file di codice modificato dopo la review', () => {
  const { root } = planReady();
  put(root, 'src/a.cjs', `${NEW_A}// extra\n`);
  assert.match(runMain(root, ['check', '--plan', PLAN_ID]).text, /sha256 di src\/a\.cjs diverso/);
  const bad = makeRepo();
  writePlan(bad, { baseline: 'zzz' });
  const r = runMain(bad, ['review', '--plan', PLAN_ID]);
  assert.equal(r.status, 1);
  assert.match(r.err[0], /^errore: baseline del piano non valida: zzz/);
  writePlan(bad, { baseline: '0'.repeat(40) });
  assert.match(runMain(bad, ['review', '--plan', PLAN_ID]).err[0], /baseline del piano non valida/);
});

test('argomenti --plan: uso errato esce 2, --base con --plan e vietato', () => {
  const root = makeRepo();
  writePlan(root);
  for (const argv of [['check', '--plan'], ['check', '--plan', PLAN_ID, 'x'], ['check', '--plan', PLAN_ID, '--tests'], ['check', '--plan', PLAN_ID, '--altro', 'a'], ['review', '--base', 'HEAD']]) {
    assert.equal(runMain(root, argv).status, 2, argv.join(' '));
  }
  const both = runMain(root, ['review', '--plan', PLAN_ID, '--base', 'HEAD']);
  assert.equal(both.status, 2);
  assert.match(both.err[0], /--base non ammesso con --plan/);
});

// ---- riapertura: output = file che differiscono dalla base, --base light:<X> ----
const planFiles = (...files) => ({ files, tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }] });
const reviewPlan = (root, ...extra) => runMain(root, ['review', '--plan', PLAN_ID, ...extra]);
const checkPlan = (root) => runMain(root, ['check', '--plan', PLAN_ID]);
const planReviewFile = (root) => path.join(planOut(root), 'review.json');
const readReview = (root) => JSON.parse(fs.readFileSync(planReviewFile(root), 'utf8'));

function committedRepo() {
  const root = makeRepo();
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'lavoro');
  return root;
}

test('differs: new oppure almeno un intervallo, mai per righe uguali o soli fine riga', () => {
  const root = makeRepo();
  const spawn = fakeSpawn();
  assert.equal(qr.differs(root, 'HEAD', 'src/a.cjs', spawn), true);
  assert.equal(qr.differs(root, 'HEAD', 'src/b.cjs', spawn), true);
  put(root, 'src/a.cjs', BASE_A.replace(/\n/g, '\r\n'));
  assert.equal(qr.differs(root, 'HEAD', 'src/a.cjs', spawn), false);
  assert.equal(qr.differs(root, 'HEAD', 'tests/a.test.cjs'), true);
});

test('criterio 13: file eliminato e file modificato, si misura solo quello rimasto', () => {
  const root = makeRepo();
  fs.rmSync(path.join(root, 'src/b.cjs'));
  writePlan(root, planFiles('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'));
  const r = reviewPlan(root);
  assert.equal(r.status, 0, r.text);
  assert.deepEqual(readReview(root).files.map((f) => f.path), ['src/a.cjs', 'tests/a.test.cjs']);
  put(root, 'src/b.cjs', B_SRC);
  writeReceipt(root, (q) => { q.files = q.files.filter((f) => f.path !== 'src/b.cjs'); q.crap = q.crap.filter((c) => c.file !== 'src/b.cjs'); }, path.dirname(planOut(root)));
  fs.rmSync(path.join(root, 'src/b.cjs'));
  const c = checkPlan(root);
  assert.equal(c.status, 0, c.text);
});

test('criteri 14-15: solo il file cambiato e misurato, poi un file non in ricevuta lo respinge', () => {
  const root = committedRepo();
  put(root, 'src/a.cjs', `${NEW_A}// più\n`);
  writePlan(root, { ...planFiles('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'), baseline: git(root, 'rev-parse', 'HEAD^{tree}') });
  const r = reviewPlan(root);
  assert.equal(r.status, 0, r.text);
  assert.deepEqual(readReview(root).files.map((f) => f.path), ['src/a.cjs']);
  writeReceipt(root, (q) => { q.files = q.files.filter((f) => f.path === 'src/a.cjs'); q.crap = q.crap.filter((c) => c.file === 'src/a.cjs'); }, path.dirname(planOut(root)));
  const ok = checkPlan(root);
  assert.equal(ok.status, 0, ok.text);
  put(root, 'src/b.cjs', `${B_SRC}// b\n`);
  const bad = checkPlan(root);
  assert.equal(bad.status, 1);
  assert.match(bad.text, /src\/b\.cjs assente da review\.json/);
});

test('criteri 16 e 19: niente da misurare, anche con soli fine riga; review.json non scritto', () => {
  const root = committedRepo();
  const baseline = git(root, 'rev-parse', 'HEAD^{tree}');
  writePlan(root, { ...planFiles('src/a.cjs', 'src/b.cjs'), baseline });
  const none = reviewPlan(root);
  assert.equal(none.status, 1);
  assert.equal(none.err[0], `errore: nessun file di codice del piano ${PLAN_ID} differisce dalla base ${baseline}: niente da misurare`);
  assert.equal(fs.existsSync(planReviewFile(root)), false);
  put(root, 'src/a.cjs', NEW_A.replace(/\n/g, '\r\n'));
  assert.match(reviewPlan(root).err[0], /niente da misurare/);
  assert.equal(fs.existsSync(planReviewFile(root)), false);
});

test('criterio 17: un file riportato alla base dopo la review fa rigenerare la review', () => {
  const { root } = planReady();
  git(root, 'checkout', '--', 'src/a.cjs');
  const r = checkPlan(root);
  assert.equal(r.status, 1);
  assert.match(r.text, /src\/a\.cjs in review\.json non differisce più dalla base: rigenera review/);
  assert.doesNotMatch(r.text, /src\/b\.cjs in review\.json/);
});

test('criteri 18 e 20: baseCommit alterato rifiutato, review senza baseRef confrontata con la baseline', () => {
  const { root } = planReady();
  const file = planReviewFile(root);
  const rev = readReview(root);
  assert.equal(rev.baseRef, null);
  fs.writeFileSync(file, JSON.stringify({ ...rev, baseCommit: git(root, 'rev-parse', 'HEAD') }));
  const bad = checkPlan(root);
  assert.equal(bad.status, 1);
  assert.match(bad.text, /baseCommit di review\.json non corrisponde alla base ammessa \(baseline del piano\)/);
  const { baseRef: _tolto, ...old } = rev;
  fs.writeFileSync(file, JSON.stringify(old));
  assert.equal(checkPlan(root).status, 0);
});

function lightPlanRepo(extra) {
  const root = makeRepo();
  const baseCommit = git(root, 'rev-parse', 'HEAD');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'lavoro di X');
  if (extra !== false) git(root, 'update-ref', `refs/caronte/light/${LIGHT_ID}`, baseCommit);
  writePlan(root, { ...planFiles('src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'), baseline: git(root, 'rev-parse', 'HEAD^{tree}') });
  return { root, baseCommit };
}

test('criteri 11 e 20: --base light:<X> misura il file di X, check ricalcola la base dal ref', () => {
  const { root, baseCommit } = lightPlanRepo();
  assert.match(reviewPlan(root).err[0], /niente da misurare/);
  const r = reviewPlan(root, '--base', `light:${LIGHT_ID}`);
  assert.equal(r.status, 0, r.text);
  const rev = readReview(root);
  assert.equal(rev.baseCommit, baseCommit);
  assert.equal(rev.baseRef, `light:${LIGHT_ID}`);
  assert.deepEqual(rev.files.find((f) => f.path === 'src/a.cjs').ranges, [[7, 7], [12, 12]]);
  writeReceipt(root, undefined, path.dirname(planOut(root)));
  const c = checkPlan(root);
  assert.equal(c.status, 0, c.text);
  const q = JSON.parse(fs.readFileSync(path.join(planOut(root), 'quality.json'), 'utf8'));
  assert.ok(q.files.some((f) => f.path === 'src/a.cjs'));
  fs.writeFileSync(planReviewFile(root), JSON.stringify({ ...rev, baseRef: null }));
  assert.match(checkPlan(root).text, /baseCommit di review\.json non corrisponde alla base ammessa \(baseline del piano\)/);
  fs.writeFileSync(planReviewFile(root), JSON.stringify({ ...rev, baseCommit: git(root, 'rev-parse', 'HEAD') }));
  assert.match(checkPlan(root).text, /non corrisponde alla base ammessa \(light:/);
});

test('criterio 20: ref light mancante durante check rifiuta con exit 1', () => {
  const { root } = lightPlanRepo();
  reviewPlan(root, '--base', `light:${LIGHT_ID}`);
  writeReceipt(root, undefined, path.dirname(planOut(root)));
  git(root, 'update-ref', '-d', `refs/caronte/light/${LIGHT_ID}`);
  const c = checkPlan(root);
  assert.equal(c.status, 1);
  assert.match(c.text, new RegExp(`ref light:${LIGHT_ID} assente`));
});

test('criterio 12: --base con --plan ammette solo light:<X> valido con ref presente', () => {
  const { root } = lightPlanRepo(false);
  for (const bad of ['HEAD', 'light:../x', 'light:', 'light:a/b', 'xlight:abc', 'light:abc ']) {
    const r = reviewPlan(root, '--base', bad);
    assert.equal(r.status, 2, bad);
    assert.match(r.err[0], /--base non ammesso con --plan/);
  }
  const notId = reviewPlan(root, '--base', 'light:abc');
  assert.equal(notId.status, 1);
  assert.equal(notId.err[0], 'errore: ID non valido: abc');
  const absent = reviewPlan(root, '--base', `light:${LIGHT_ID}`);
  assert.equal(absent.status, 2);
  assert.equal(absent.err[0], `errore: ref light:${LIGHT_ID} assente: concedi il rimedio dal gate`);
  assert.equal(fs.existsSync(planReviewFile(root)), false);
});

test('la riga USO mostra --base light:<id> per --plan', () => {
  const err = [];
  assert.equal(qr.main(['x'], {}, () => {}, (s) => err.push(s)), 2);
  assert.match(err[0], /--plan <id> \[--base light:<id>\]/);
});

// ---- review --base light:<id> ----
const LIGHT_ID = OTHER_ID;

function lightRepo(transferred) {
  const root = makeRepo();
  const baseCommit = git(root, 'rev-parse', 'HEAD');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'lavoro di X');
  if (transferred) put(root, path.join(workOf(root, LIGHT_ID), 'transferred.json'), JSON.stringify({ manifest: '.icm/r/run.json', stage: '02', baseCommit, ref: 'refs/caronte/x', ...transferred }));
  return { root, baseCommit };
}

test('review --base light:<id> usa baseCommit di transferred.json e produce intervalli', () => {
  const { root, baseCommit } = lightRepo({});
  const plain = qr.review(root, DIR, { spawn: fakeSpawn() });
  assert.deepEqual(plain.files.find((f) => f.path === 'src/a.cjs').ranges, []);
  const r = runMain(root, ['review', DIR, '--base', `light:${LIGHT_ID}`]);
  assert.equal(r.status, 0, r.text);
  const data = JSON.parse(read(root, `${DIR}/output/review.json`));
  assert.equal(data.baseCommit, baseCommit);
  assert.deepEqual(data.files.find((f) => f.path === 'src/a.cjs').ranges, [[7, 7], [12, 12]]);
  assert.equal(data.files.find((f) => f.path === 'src/b.cjs').ranges, 'new');
});

test('review --base light:<id> rifiuta id non valido, transferred.json assente o senza baseCommit', () => {
  const { root } = lightRepo(null);
  for (const bad of ['xyz', '../x', '', "3A785CD4-07AA-43DA-A181-51EEC3719381", `${LIGHT_ID}/..`]) {
    const r = runMain(root, ['review', DIR, '--base', `light:${bad}`]);
    assert.equal(r.status, 1, bad);
    assert.match(r.err[0], /^errore: ID non valido: /);
  }
  const missing = runMain(root, ['review', DIR, '--base', `light:${LIGHT_ID}`]);
  assert.equal(missing.status, 1);
  assert.equal(missing.err[0], `errore: transferred.json mancante per ${LIGHT_ID}`);
  assert.equal(fs.existsSync(path.join(root, DIR, 'output', 'review.json')), false);
  for (const baseCommit of [undefined, '', 'HEAD', '--foo', 7]) {
    const t = lightRepo({ baseCommit });
    const r = runMain(t.root, ['review', DIR, '--base', `light:${LIGHT_ID}`]);
    assert.equal(r.status, 1, String(baseCommit));
    assert.equal(r.err[0], `errore: baseCommit assente o non valido in transferred.json per ${LIGHT_ID}`);
  }
  const ghost = lightRepo({ baseCommit: '0'.repeat(40) });
  assert.match(runMain(ghost.root, ['review', DIR, '--base', `light:${LIGHT_ID}`]).err[0], /^errore: commit base non valido: 0{40}/);
});

test('review --base light:<id> controlla manifest e stage di transferred.json', () => {
  const wrongManifest = lightRepo({ manifest: '.icm/altro/run.json' });
  const m = runMain(wrongManifest.root, ['review', DIR, '--base', `light:${LIGHT_ID}`]);
  assert.equal(m.status, 1);
  assert.equal(m.err[0], 'errore: manifest di transferred.json non corrisponde alla fase: .icm/altro/run.json');
  const noManifest = lightRepo({ manifest: undefined });
  assert.match(runMain(noManifest.root, ['review', DIR, '--base', `light:${LIGHT_ID}`]).err[0], /manifest di transferred\.json non corrisponde/);
  const wrongStage = lightRepo({ stage: '03' });
  const s = runMain(wrongStage.root, ['review', DIR, '--base', `light:${LIGHT_ID}`]);
  assert.equal(s.status, 1);
  assert.equal(s.err[0], 'errore: stage di transferred.json non corrisponde alla fase: 03');
  const spaced = lightRepo({ manifest: '.icm\\r\\run.json' });
  assert.equal(runMain(spaced.root, ['review', `${DIR}/`, '--base', `light:${LIGHT_ID}`]).status, 0);
});

test('review accetta ancora un riferimento Git che inizia come light senza prefisso', () => {
  const { root } = lightRepo(null);
  assert.equal(runMain(root, ['review', DIR, '--base', 'HEAD']).status, 0);
  assert.match(runMain(root, ['review', DIR, '--base', 'light']).err[0], /commit base non valido: light/);
});

// ---- worktree reale e prova da capo a fondo con ub-quality ----
test('review e check --plan in un worktree reale usano il git-dir del worktree', () => {
  const main = makeRepo();
  const baseTree = git(main, 'rev-parse', 'HEAD^{tree}');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'lavoro');
  const holder = mkTmp('qr-wt-');
  const wt = path.join(holder, 'wt');
  try {
    git(main, 'worktree', 'add', '-q', '-b', 'lavoro-wt', wt);
    const gitDir = git(wt, 'rev-parse', '--absolute-git-dir');
    assert.notEqual(gitDir, path.join(main, '.git'));
    const work = path.join(gitDir, 'claude-routing-work', PLAN_ID);
    put(wt, path.join(work, 'plan.json'), JSON.stringify({
      files: ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'],
      tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }],
      baseline: baseTree,
    }));
    const before = fs.readdirSync(wt).sort();
    const rev = runMain(wt, ['review', '--plan', PLAN_ID]);
    assert.equal(rev.status, 0, rev.text);
    const outDir = path.join(work, 'quality', 'output');
    assert.equal(rev.out[0], `review: ${path.join(outDir, 'review.json')}`);
    assert.deepEqual(JSON.parse(read(wt, path.join(outDir, 'review.json'))).files.map((f) => f.path), ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs']);
    writeReceipt(wt, undefined, path.join(work, 'quality'));
    const chk = runMain(wt, ['check', '--plan', PLAN_ID]);
    assert.deepEqual([chk.status, chk.out], [0, [`OK piano ${PLAN_ID}`]], chk.text);
    assert.deepEqual(fs.readdirSync(path.join(work, 'quality')).sort(), ['output']);
    assert.deepEqual(fs.readdirSync(wt).sort(), before);
    assert.equal(git(wt, 'status', '--porcelain'), '');
    assert.equal(fs.existsSync(path.join(main, '.git', 'claude-routing-work')), false);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: main });
    fs.rmSync(holder, { recursive: true, force: true });
    fs.rmSync(main, { recursive: true, force: true });
  }
});

const ubq = require('../tools/ub-quality/ub-quality.cjs');

const mutFormEdn = ([n, s, e]) => `{:id "defn/${n}" :kind "defn" :file "x" :line ${s} :end-line ${e} :hash "h" :killed 1 :survived 0 :uncovered 0 :sites 1}`;
const mutDoc = (source, ns, forms) => `{:version 1 :tested-at "${new Date().toISOString()}" :source "${source}" :namespace "${ns}" :outcomes {} :forms [${forms.map(mutFormEdn).join(' ')}]}`;
const crapEntryEdn = ([n, ns, c]) => `{:name "${n}", :namespace "${ns}", :complexity 1, :coverage 1.0, :crap ${c}.0}`;
const crapEdn = (entries) => `{:entries [${entries.map(crapEntryEdn).join(' ')}]}`;

const CANARY_NAME = '__caronte_canary__.ts';
// Dryer finto: scrive <--root>/.metrics/dry.edn con la coppia canarino-copia per ogni file analizzato.
function fakeDryerRun(args) {
  const tmpRoot = args[args.indexOf('--root') + 1];
  const names = args.slice(args.indexOf('--format') + 2);
  const cands = [];
  for (const f of names.filter((n) => n !== CANARY_NAME)) {
    const text = fs.readFileSync(path.join(tmpRoot, f), 'utf8');
    if (spawnSync(process.execPath, ['--check', '-'], { input: text }).status !== 0) continue;
    const at = text.split('\n').findIndex((l) => l.includes('function __caronteDryCanary__')) + 1;
    if (at > 0) cands.push(`{:score 1.0 :language "ts" :left-nodes 30 :right-nodes 30 :left {:file "${f}" :start-line ${at} :end-line ${at + 8}} :right {:file "${CANARY_NAME}" :start-line 1 :end-line 9}}`);
  }
  fs.mkdirSync(path.join(tmpRoot, '.metrics'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, '.metrics', 'dry.edn'), `{:candidates [${cands.join(' ')}]}\n`);
}

// Esegue il vero ub-quality con tool finti che producono lcov, crap e mutazioni coerenti col repository.
function realUbQuality(root, qualityDir) {
  const tools = mkTmp('qr-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(tools, t));
  const spawn = (cmd, args, opts) => {
    const base = path.basename(cmd);
    if (String(args[0]).endsWith('lint.cjs')) return { status: 0, stdout: checkOutput(root, args[args.indexOf('--base') + 1], args.slice(args.indexOf('--json') + 1)) + '\n' };
    if (cmd === process.execPath) {
      put(root, 'coverage/lcov.info', `SF:${root}/src/a.cjs\nend_of_record\nSF:${root}/src/b.cjs\nend_of_record\n`);
    } else if (base === 'crapper') {
      put(root, '.metrics/crap.edn', crapEdn([['oldFn', 'src.a', 1], ['target', 'src.a', 2], ['outer', 'src.a', 3], ['inner', 'src.a', 2], ['b', 'src.b', 2]]));
    } else if (base === 'mutator') {
      put(root, '.metrics/mutate/src.a.edn', mutDoc('src/a.cjs', 'src.a', [['oldFn', 2, 4], ['target', 6, 8], ['outer', 10, 15], ['inner', 11, 13]]));
      put(root, '.metrics/mutate/src.b.edn', mutDoc('src/b.cjs', 'src.b', [['b', 2, 4]]));
    } else if (base === 'dryer') {
      if (args.includes('--root')) fakeDryerRun(args);
    } else if (/^git(\.exe)?$/.test(base)) {
      return spawnSync(cmd, args, opts);
    }
    return { status: 0, stdout: '' };
  };
  const lines = [];
  try {
    const status = ubq.main(['--run', '--receipt', qualityDir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'],
      { UB_TOOLS_DIR: tools }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root, statfs: () => ({ bavail: 4e9, bsize: 1, files: 1e6, ffree: 1e6 }) });
    return { status, lines };
  } finally {
    fs.rmSync(tools, { recursive: true, force: true });
  }
}

test('ricevuta del vero ub-quality con --receipt assoluto: check --plan la accetta e dopo una modifica la respinge', () => {
  const root = makeRepo();
  try {
    writePlan(root);
    assert.equal(runMain(root, ['review', '--plan', PLAN_ID]).status, 0);
    const qualityDir = path.dirname(planOut(root));
    const made = realUbQuality(root, qualityDir);
    assert.equal(made.status, 0, made.lines.join('\n'));
    assert.equal(JSON.parse(read(root, path.join(planOut(root), 'quality.json'))).stage, PLAN_ID);
    assert.deepEqual(fs.readdirSync(qualityDir).sort(), ['output']);
    const ok = runMain(root, ['check', '--plan', PLAN_ID]);
    assert.deepEqual([ok.status, ok.out], [0, [`OK piano ${PLAN_ID}`]], ok.text);
    put(root, 'src/a.cjs', `${NEW_A}// modificato\n`);
    const ko = runMain(root, ['check', '--plan', PLAN_ID]);
    assert.equal(ko.status, 1);
    assert.match(ko.text, /sha256 di src\/a\.cjs diverso/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Ricevuta v2 (D5, D6, I3, I4, I9) e dryer (DR3, DR5-DR10)
// ---------------------------------------------------------------------------
const HANDOFF = `${DIR}/output/handoff.md`;
const V2_OUTPUTS = [...OUTPUTS, HANDOFF];
const EDN_REL = `${DIR}/output/logs/dry.edn`;
const SUBJECTS = ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'];
const TEST_CMD = 'node --test tests/a.test.cjs';
const lineText = (root, rel, s, e) => read(root, rel).toString('utf8').replace(/\r\n/g, '\n').split('\n').slice(s - 1, e).join('\n');
const has = (r, text) => r.reasons.some((x) => x.includes(text));
const form = (id, line, endLine, sites = 2) => ({ id, line, endLine, sites, killed: sites, survived: 0, uncovered: 0 });
const A_FORMS = [form('oldFn', 2, 4), form('target', 6, 8), form('outer', 10, 15), form('inner', 11, 13)];

function makeTools() {
  const dir = mkTmp('qr-tools-');
  put(dir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  put(dir, 'mutator/src/mutator/cli.py', 'y = 2\n');
  return dir;
}

const candEdnText = (c) => ` {:score ${c.score}\n  :language "typescript"\n  :left {:file "${c.l[0]}", :start-line ${c.l[1]}, :end-line ${c.l[2]}}\n  :right {:file "${c.r[0]}", :start-line ${c.r[1]}, :end-line ${c.r[2]}}\n  :left-nodes 108\n  :right-nodes 108}`;
const ednOf = (cands) => `{:candidates [\n${cands.map(candEdnText).join('\n')}\n]}\n`;
const PAIR_CAND = { score: 0.9, l: ['src/a.cjs.ts', 6, 8], r: ['src/b.cjs.ts', 2, 4] };

function pairOf(root, cand) {
  const l = { file: cand.l[0].replace(/\.ts$/, ''), start: cand.l[1], end: cand.l[2] };
  const r = { file: cand.r[0].replace(/\.ts$/, ''), start: cand.r[1], end: cand.r[2] };
  const side = (s) => ({ ...s, sha256: sha(lineText(root, s.file, s.start, s.end)) });
  const left = side(l);
  const right = side(r);
  return { id: qr.dryPairId(left, right), score: cand.score, touched: true, left, right };
}

function mutationOf(root, over = {}, dir = DIR) {
  const log = `${dir}/output/logs/mutator.log`;
  return {
    mode: 'full', fingerprint: null, workers: 2, timeoutFactor: 2, command: TEST_CMD,
    sites: 8, killed: 8, survived: 0, uncovered: 0, executed: 8, forms: A_FORMS.map((f) => ({ ...f })), outcomes: {},
    snapshot: { before: 'a', after: 'a' }, log: { path: log, sha256: sha(read(root, log)) }, exit: 0,
    timeouts: null, tests: { selected: ['tests/a.test.cjs'], excluded: [] }, ...over,
  };
}

// Scrive una ricevuta v2 coerente; `tweak(q, ctx)` altera quality.json dopo i valori di default.
function writeV2(root, dir, opts = {}) {
  const { cands = [], motivate = [], tweak = () => {}, handoff, analyzed, review } = opts;
  const live = cands.filter((c) => c.score >= 0.8 && !c.skip && !/canary|canarino/i.test(c.l[0] + c.r[0]));
  put(root, `${dir}/output/logs/dry.edn`, ednOf(cands));
  put(root, `${dir}/output/logs/dryer.log`, 'dryer\n');
  const q = writeReceipt(root, (x) => {
    x.version = 2;
    x.host = { cpus: 4, loadavg: [0.1, 0.1, 0.1] };
    const rv = JSON.parse(read(root, `${dir}/output/review.json`));
    x.lint = writeLint(root, path.isAbsolute(dir) ? path.relative(root, dir) : dir, rv.files.map((f) => f.path), { base: rv.baseCommit });
    x.tools.dryer = { exit: 0, log: `${dir}/output/logs/dryer.log`, logSha256: sha(read(root, `${dir}/output/logs/dryer.log`)) };
    for (const f of x.files.filter((y) => y.path !== 'tests/a.test.cjs')) {
      f.mutation = mutationOf(root, f.path === 'src/b.cjs' ? { forms: [form('b', 2, 4)], sites: 2, killed: 2, executed: 2 } : {}, dir);
    }
    const pairs = live.map((c) => pairOf(root, c));
    const ednSha = sha(read(root, `${dir}/output/logs/dry.edn`));
    x.dry = {
      threshold: 0.8, minLines: 4, minNodes: 20, edn: { path: `${dir}/output/logs/dry.edn`, sha256: ednSha },
      corpus: { count: 3, sha256: sha('corpus') },
      analyzed: analyzed || SUBJECTS.map((file) => ({ file, ext: path.extname(file), canary: true, nodeCheck: 0 })),
      pairs, untouched: 0,
    };
    tweak(x, { root });
  }, dir);
  if (review) {
    const rp = `${dir}/output/review.json`;
    const rv = JSON.parse(read(root, rp));
    review(rv);
    put(root, rp, JSON.stringify(rv));
  }
  const ids = live.map((c) => pairOf(root, c).id);
  const dryLog = sha(read(root, `${dir}/output/logs/dry.edn`)).slice(0, 12);
  const line = `Dryer: ${live.length} coppie toccate, ${motivate.length} motivate, 0 non toccate, log ${dryLog}`;
  put(root, HANDOFF, handoff === undefined ? `# handoff\n${line}\n${ids.join('\n')}\n` : handoff);
  return q;
}

function readyV2(opts = {}) {
  const root = makeRepo(opts.outputs || V2_OUTPUTS);
  const toolsDir = makeTools();
  qr.review(root, DIR, { spawn: fakeSpawn() });
  const wrapped = { ...opts, tweak: (q, c) => (opts.tweak || (() => {}))(q, { ...c, toolsDir }) };
  writeV2(root, DIR, { ...wrapped, review: (rv) => { rv.equivalent = (opts.motivate || []).map((id) => ({ id, reason: 'equivalente' })); } });
  return { root, toolsDir };
}

const verdictV2 = (ctx, tests = ['tests/a.test.cjs']) => qr.check(ctx.root, DIR, tests, { spawn: fakeSpawn(0), toolsDir: ctx.toolsDir });
const mutOf = (q, rel = 'src/a.cjs') => q.files.find((f) => f.path === rel).mutation;
const rejects = (opts, text) => {
  const ctx = readyV2(opts);
  const r = verdictV2(ctx);
  assert.equal(r.ok, false);
  assert.ok(has(r, text), `atteso "${text}", ottenuto ${JSON.stringify(r.reasons)}`);
  return r;
};

test('v2: una ricevuta completa in modalita full senza coppie e con handoff valido passa', () => {
  assert.deepEqual(verdictV2(readyV2()), { ok: true, reasons: [] });
});

test('v1: una ricevuta v1 senza dryer ne mutation resta valida e invariata', () => {
  const { root } = ready();
  assert.deepEqual(verdict(root), { ok: true, reasons: [] });
});

test('v2: mode sconosciuto, workers non validi, exit non numerica', () => {
  rejects({ tweak: (q) => { mutOf(q).mode = 'rapido'; } }, 'src/a.cjs: mutation.mode non valido: rapido');
  rejects({ tweak: (q) => { mutOf(q).workers = 0; } }, 'src/a.cjs: mutation.workers non intero o minore di 1');
  rejects({ tweak: (q) => { mutOf(q).workers = 1.5; } }, 'mutation.workers non intero');
  rejects({ tweak: (q) => { mutOf(q).exit = '0'; } }, 'src/a.cjs: mutation.exit non numerica');
  assert.deepEqual(verdictV2(readyV2({ tweak: (q) => { mutOf(q).workers = 1; } })), { ok: true, reasons: [] });
});

test('v2: killed+survived+uncovered diverso da sites respinto solo per le funzioni toccate', () => {
  rejects({ tweak: (q) => { mutOf(q).forms[1].killed = 1; } }, 'src/a.cjs: target killed+survived+uncovered diverso da sites');
  const ctx = readyV2({ tweak: (q) => { mutOf(q).forms[0].killed = 0; } });
  assert.deepEqual(verdictV2(ctx), { ok: true, reasons: [] });
  rejects({ tweak: (q) => { delete mutOf(q).forms; } }, 'src/a.cjs: mutation.forms mancante');
});

test('v2 lines: funzione toccata fuori da lines respinta, dentro accettata, a confine incluso', () => {
  const lines = (q, l) => { Object.assign(mutOf(q), { mode: 'lines', lines: l }); Object.assign(mutOf(q, 'src/b.cjs'), {}); };
  rejects({ tweak: (q) => lines(q, [[6, 8]]) }, 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[6, 8], [14, 15]]) }, 'src/a.cjs: funzione toccata inner (righe 11-13) fuori da lines');
  assert.deepEqual(verdictV2(readyV2({ tweak: (q) => lines(q, [[6, 15]]) })), { ok: true, reasons: [] });
  rejects({ tweak: (q) => lines(q, [[8, 10]]) }, 'src/a.cjs: funzione toccata inner (righe 11-13) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[8, 11]]) }, 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[9, 9]]) }, 'fuori da lines');
  rejects({ tweak: (q) => lines(q, null) }, 'src/a.cjs: mutation.lines mancante o non valido con modalità lines');
});

test('v2: un file nuovo alla base ammette solo full', () => {
  rejects({ tweak: (q) => { mutOf(q, 'src/b.cjs').mode = 'lines'; mutOf(q, 'src/b.cjs').lines = [[1, 5]]; } }, 'src/b.cjs: file assente alla base, la modalità lines non è ammessa (solo full)');
  rejects({ tweak: (q) => { mutOf(q, 'src/b.cjs').mode = 'incremental'; } }, 'src/b.cjs: file assente alla base, la modalità incremental non è ammessa (solo full)');
});

function incremental(q, c, over = {}, lines) {
  const m = mutOf(q);
  const fp = qr.fingerprint({ root: c.root, source: 'src/a.cjs', tests: ['tests/a.test.cjs'], command: TEST_CMD, timeoutFactor: 2, toolsDir: c.toolsDir });
  Object.assign(m, { mode: 'incremental', fingerprint: { ...fp, ...over } });
  if (lines) m.lines = lines;
}

test('v2 incremental: impronta identica accettata; campo diverso, sorgente diverso o lines mancante in modo lines respinti', () => {
  assert.deepEqual(verdictV2(readyV2({ tweak: (q, c) => incremental(q, c) })), { ok: true, reasons: [] });
  assert.deepEqual(verdictV2(readyV2({ tweak: (q, c) => incremental(q, c, {}, [[6, 15]]) })), { ok: true, reasons: [] });
  rejects({ tweak: (q, c) => incremental(q, c, { deps: 'x' }) }, 'src/a.cjs: impronta ricalcolata diversa (deps)');
  rejects({ tweak: (q, c) => incremental(q, c, { mutator: 'x' }) }, 'impronta ricalcolata diversa (mutator)');
  rejects({ tweak: (q, c) => incremental(q, c, { node: 'v1' }) }, 'impronta ricalcolata diversa (node)');
  rejects({ tweak: (q, c) => incremental(q, c, { source: 'x' }) }, 'src/a.cjs: sorgente cambiato, incremental vietato');
  rejects({ tweak: (q, c) => incremental(q, c, {}, [[6, 8]]) }, 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines');
  rejects({ tweak: (q, c) => { incremental(q, c); mutOf(q).fingerprint = null; } }, 'src/a.cjs: mutation.fingerprint mancante');
});

test('v2 incremental: sorgenti del mutator illeggibili rendono l impronta non ricalcolabile', () => {
  const ctx = readyV2({ tweak: (q, c) => incremental(q, c) });
  const r = qr.check(ctx.root, DIR, ['tests/a.test.cjs'], { spawn: fakeSpawn(0), toolsDir: path.join(ctx.root, 'assente') });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'src/a.cjs: impronta non ricalcolabile, incremental non ammesso'));
});

test('v2: timeouts null solo con il comando canonico, intero >= 0 altrimenti', () => {
  rejects({ tweak: (q) => { mutOf(q).timeouts = 0; } }, 'src/a.cjs: timeouts deve essere null con il comando canonico');
  rejects({ tweak: (q) => { mutOf(q).command = 'node --test x'; } }, 'src/a.cjs: timeouts deve essere un intero >= 0 con un comando diverso dal canonico');
  rejects({ tweak: (q) => { Object.assign(mutOf(q), { command: 'node --test x', timeouts: -1 }); } }, 'timeouts deve essere un intero >= 0');
  assert.deepEqual(verdictV2(readyV2({ tweak: (q) => { Object.assign(mutOf(q), { command: 'node --test x', timeouts: 0 }); } })), { ok: true, reasons: [] });
});

test('v2: tests selected ed excluded devono essere array disgiunti', () => {
  rejects({ tweak: (q) => { mutOf(q).tests = { selected: ['tests/a.test.cjs'], excluded: ['tests/a.test.cjs'] }; } }, 'src/a.cjs: test sia selezionati sia esclusi: tests/a.test.cjs');
  rejects({ tweak: (q) => { mutOf(q).tests = { selected: 'x', excluded: [] }; } }, 'src/a.cjs: mutation.tests deve avere selected ed excluded come array');
  rejects({ tweak: (q) => { delete mutOf(q).tests; } }, 'mutation.tests deve avere selected ed excluded');
});

test('v2: il log del mutator per file deve esistere e corrispondere allo sha256', () => {
  rejects({ tweak: (q) => { mutOf(q).log.sha256 = 'f'.repeat(64); } }, 'src/a.cjs mutation: sha256 del log diverso dalla ricevuta');
  rejects({ tweak: (q) => { mutOf(q).log.path = 'non/esiste.log'; } }, 'src/a.cjs mutation: log mancante');
  rejects({ tweak: (q) => { delete mutOf(q).log; } }, 'src/a.cjs: mutation.log mancante');
  rejects({ tweak: (q) => { delete q.files.find((f) => f.path === 'src/a.cjs').mutation; } }, 'src/a.cjs: mutation mancante in quality.json v2');
});

function reuse(q, c, kind, prevOver) {
  const m = mutOf(q);
  incremental(q, c);
  const prev = JSON.parse(JSON.stringify(m.fingerprint));
  m.reuse = { kind, previous: prevOver ? prevOver(prev) : prev };
}

test('v2 reuse: same e test-prefix validi', () => {
  assert.deepEqual(verdictV2(readyV2({ tweak: (q, c) => reuse(q, c, 'same') })), { ok: true, reasons: [] });
  const grown = (prev) => {
    const t = read(c0.root, 'tests/a.test.cjs');
    prev.tests['tests/a.test.cjs'] = { size: 5, sha256: sha(t.subarray(0, 5)) };
    return prev;
  };
  const c0 = { root: null };
  const ctx = readyV2({ tweak: (q, c) => { c0.root = c.root; reuse(q, c, 'test-prefix', grown); } });
  assert.deepEqual(verdictV2(ctx), { ok: true, reasons: [] });
});

test('v2 reuse: same con impronta diversa, kind ignoto, test-prefix falso o con test rimosso respinti', () => {
  rejects({ tweak: (q, c) => reuse(q, c, 'same', (p) => ({ ...p, deps: 'x' })) }, 'src/a.cjs: reuse same con impronta diversa (deps)');
  rejects({ tweak: (q, c) => reuse(q, c, 'altro') }, 'src/a.cjs: reuse.kind non ammesso: altro');
  rejects({ tweak: (q, c) => { reuse(q, c, 'same'); mutOf(q).reuse = { kind: 'same' }; } }, 'src/a.cjs: reuse non valido');
  rejects({ tweak: (q, c) => reuse(q, c, 'test-prefix', (p) => { p.tests['tests/a.test.cjs'].sha256 = 'f'.repeat(64); return p; }) }, 'src/a.cjs: test tests/a.test.cjs non è un prefisso esatto di quello salvato');
  rejects({ tweak: (q, c) => reuse(q, c, 'test-prefix', (p) => { p.tests['tests/a.test.cjs'].size = 9999; return p; }) }, 'non è un prefisso esatto');
  rejects({ tweak: (q, c) => reuse(q, c, 'test-prefix', (p) => { p.tests['tests/gone.test.cjs'] = { size: 1, sha256: 'x' }; return p; }) }, 'src/a.cjs: test tests/gone.test.cjs rimosso, reuse test-prefix non ammesso');
  rejects({ tweak: (q, c) => reuse(q, c, 'test-prefix', (p) => ({ ...p, deps: 'x' })) }, 'src/a.cjs: reuse test-prefix con impronta diversa (deps)');
});

test('fingerprint: componenti, esclusioni, determinismo e null', () => {
  const root = makeRepo();
  const toolsDir = makeTools();
  const args = { root, source: 'src/a.cjs', tests: ['tests/a.test.cjs'], command: TEST_CMD, timeoutFactor: 2, toolsDir };
  const fp = qr.fingerprint(args);
  assert.deepEqual(Object.keys(fp), ['mutator', 'source', 'command', 'node', 'timeoutFactor', 'tests', 'deps']);
  assert.equal(fp.node, process.version);
  assert.equal(fp.command, TEST_CMD);
  assert.equal(fp.timeoutFactor, 2);
  assert.equal(fp.source, qr.sha256Text(read(root, 'src/a.cjs')));
  const t = read(root, 'tests/a.test.cjs');
  assert.deepEqual(fp.tests, { 'tests/a.test.cjs': { size: t.length, sha256: sha(t) } });
  assert.match(fp.mutator, /^[0-9a-f]{64}$/);
  assert.deepEqual(qr.fingerprint(args), fp);
  assert.equal(qr.fingerprint({ ...args, nodeVersion: 'v1' }).node, 'v1');
  // escluse: sorgente, .md, .icm, docs, coverage
  for (const [rel, text] of [['src/a.cjs', 'zzz'], ['README.md', 'x'], ['docs/x.js', 'x'], ['coverage/c.js', 'x'], ['.icm/z.js', 'x'], ['doc/x.js', 'x'], ['target/x.js', 'x'], ['.metrics/x.js', 'x']]) {
    const before = fp.deps;
    put(root, rel, text);
    assert.equal(qr.fingerprint(args).deps, before, rel);
  }
  assert.notEqual(qr.fingerprint(args).source, fp.source);
  // incluse: altro sorgente, test, nuovo file non tracciato
  put(root, 'src/c.cjs', 'x');
  const withC = qr.fingerprint(args).deps;
  assert.notEqual(withC, fp.deps);
  put(root, 'src/b.cjs', `${B_SRC}// x\n`);
  assert.notEqual(qr.fingerprint(args).deps, withC);
  put(root, 'tests/a.test.cjs', `${t}// x\n`);
  assert.notEqual(qr.fingerprint(args).tests['tests/a.test.cjs'].sha256, fp.tests['tests/a.test.cjs'].sha256);
  // mutator
  put(toolsDir, 'mutator/src/mutator/engine.py', 'x = 2\n');
  assert.notEqual(qr.fingerprint(args).mutator, fp.mutator);
  // null
  assert.equal(qr.fingerprint({ ...args, toolsDir: path.join(root, 'no') }), null);
  assert.equal(qr.fingerprint({ ...args, spawn: () => ({ status: 128, stdout: '' }) }), null);
  assert.equal(qr.fingerprint({ ...args, tests: ['tests/nope.cjs'] }), null);
  assert.equal(qr.fingerprint({ ...args, source: 'src/nope.cjs' }), null);
  const empty = mkTmp('qr-empty-');
  assert.equal(qr.fingerprint({ ...args, toolsDir: empty }), null);
});

test('dryPairId: stabile per scambio lati e spostamento di righe, cambia con un carattere', () => {
  const a = { file: 'src/a.cjs', text: 'x\r\ny' };
  const b = { file: 'src/b.cjs', text: 'z' };
  const id = qr.dryPairId(a, b);
  assert.match(id, /^[0-9a-f]{12}$/);
  assert.equal(qr.dryPairId(b, a), id);
  assert.equal(qr.dryPairId({ ...a, text: 'x\ny' }, b), id);
  assert.equal(id, sha(['dry', 'src/a.cjs', sha('x\ny'), 'src/b.cjs', sha('z')].join('\n')).slice(0, 12));
  assert.notEqual(qr.dryPairId({ ...a, text: 'x\nY' }, b), id);
  assert.notEqual(qr.dryPairId(a, { ...b, file: 'src/c.cjs' }), id);
  assert.equal(qr.dryPairId({ file: 'src\\a.cjs', sha256: sha('x\ny') }, { file: 'src/b.cjs', sha256: sha('z') }), id);
  const same1 = qr.dryPairId({ file: 'p', text: 'b' }, { file: 'p', text: 'a' });
  assert.equal(same1, qr.dryPairId({ file: 'p', text: 'a' }, { file: 'p', text: 'b' }));
});

test('parseDryEdn e dryOriginalPath: formato reale, suffissi e errori', () => {
  const text = ';; c\n{:candidates [\n {:score 1.0\n  :language "typescript"\n  :left {:file ".claude/hooks/a.cjs.ts", :start-line 26, :end-line 31}\n  :right {:file "src/b.jsx.tsx", :start-line 46, :end-line 51}\n  :left-nodes 108\n  :right-nodes 108}\n {:score 0.5 :left {:file "x.ts" :start-line 1 :end-line 2} :right {:file "y.mjs.ts" :start-line 3 :end-line 4}}\n]}\n';
  const c = qr.parseDryEdn(text);
  assert.equal(c.length, 2);
  assert.deepEqual(c[0], { score: 1, language: 'typescript', leftNodes: 108, rightNodes: 108, left: { file: '.claude/hooks/a.cjs', start: 26, end: 31 }, right: { file: 'src/b.jsx', start: 46, end: 51 } });
  assert.equal(c[1].left.file, 'x.ts');
  assert.equal(c[1].right.file, 'y.mjs');
  assert.deepEqual(qr.parseDryEdn('{:candidates []}'), []);
  for (const [from, to] of [['a.js.ts', 'a.js'], ['a.cjs.ts', 'a.cjs'], ['a.mjs.ts', 'a.mjs'], ['a.jsx.tsx', 'a.jsx'], ['a.ts', 'a.ts'], ['a.tsx', 'a.tsx'], ['a.mts', 'a.mts'], ['a.cts', 'a.cts'], ['d\\a.cjs.ts', 'd/a.cjs']]) assert.equal(qr.dryOriginalPath(from), to);
  assert.throws(() => qr.parseDryEdn('{:x 1}'), /manca :candidates/);
  assert.throws(() => qr.parseDryEdn('{:candidates [{:left 1}]}'), /candidato senza :score/);
  assert.throws(() => qr.parseDryEdn('{:candidates [{:score 1 :left {:file "a"} :right {}}]}'), /lato di coppia non valido/);
  assert.throws(() => qr.parseDryEdn('{:candidates ['), /EDN incompleto/);
  assert.throws(() => qr.parseDryEdn('{:a}'), /numero dispari/);
  assert.throws(() => qr.parseDryEdn(']'), /inatteso/);
});

test('DR3: in v2 il dryer e obbligatorio, in v1 resta opzionale', () => {
  rejects({ tweak: (q) => { delete q.tools.dryer; } }, 'dryer: exit mancante o non numerico');
  rejects({ tweak: (q) => { q.tools.dryer.logSha256 = 'f'.repeat(64); } }, 'dryer: sha256 del log diverso dalla ricevuta');
  const { root } = ready();
  assert.equal(verdict(root).ok, true);
});

test('DR7: dry mancante o con campi di tipo sbagliato respinto', () => {
  rejects({ tweak: (q) => { delete q.dry; } }, 'dry mancante in quality.json v2');
  for (const [k, v] of [['threshold', '0.8'], ['minLines', null], ['minNodes', 'x'], ['edn', { path: 'x' }], ['corpus', { count: 'x', sha256: 'a' }], ['analyzed', {}], ['pairs', 'x'], ['untouched', 1.5]]) {
    rejects({ tweak: (q) => { q.dry[k] = v; } }, `dry.${k} mancante o di tipo errato`);
  }
  rejects({ tweak: (q) => { delete q.dry.untouched; } }, 'dry.untouched mancante o di tipo errato');
  rejects({ tweak: (q) => { q.dry.analyzed[0].canary = 'si'; } }, 'dry.analyzed mancante o di tipo errato');
  rejects({ tweak: (q) => { q.dry.analyzed[0].nodeCheck = 'x'; } }, 'dry.analyzed mancante o di tipo errato');
  rejects({ cands: [PAIR_CAND], motivate: [], tweak: (q) => { q.dry.pairs[0].touched = false; } }, 'dry.pairs mancante o di tipo errato');
});

test('DR8.1: dryer con exit diverso da 0 respinto', () => {
  rejects({ tweak: (q) => { q.tools.dryer.exit = 2; } }, 'dryer: exit 2 diverso da 0');
});

test('DR8.2: dry.edn mancante o con sha256 diverso respinto', () => {
  rejects({ tweak: (q) => { q.dry.edn.path = 'non/esiste.edn'; } }, 'dry.edn mancante: non/esiste.edn');
  rejects({ tweak: (q) => { q.dry.edn.sha256 = 'f'.repeat(64); } }, 'dry.edn: sha256 diverso dalla ricevuta');
  rejects({ tweak: (q, c) => { put(c.root, EDN_REL, '{:candidates ['); q.dry.edn.sha256 = sha(read(c.root, EDN_REL)); } }, 'dry.edn non interpretabile: EDN incompleto');
});

test('DR8.3: soglie oltre i massimi respinte, ai massimi accettate', () => {
  rejects({ tweak: (q) => { q.dry.threshold = 0.81; } }, 'dry.threshold 0.81 maggiore del massimo 0.8');
  rejects({ tweak: (q) => { q.dry.minLines = 5; } }, 'dry.minLines 5 maggiore del massimo 4');
  rejects({ tweak: (q) => { q.dry.minNodes = 21; } }, 'dry.minNodes 21 maggiore del massimo 20');
  assert.deepEqual(verdictV2(readyV2({ tweak: (q) => { Object.assign(q.dry, { threshold: 0.5, minLines: 1, minNodes: 4 }); } })), { ok: true, reasons: [] });
});

test('DR8.4: soggetto assente da analyzed, canarino non letto, node --check non riuscito', () => {
  rejects({ tweak: (q) => { q.dry.analyzed = q.dry.analyzed.filter((a) => a.file !== 'src/b.cjs'); } }, 'dryer: src/b.cjs assente da dry.analyzed');
  rejects({ tweak: (q) => { q.dry.analyzed[0].canary = false; } }, 'dryer: canarino non letto in src/a.cjs');
  rejects({ tweak: (q) => { q.dry.analyzed[0].nodeCheck = 1; } }, 'dryer: node --check non riuscito per src/a.cjs (1)');
  rejects({ tweak: (q) => { q.dry.analyzed[0].nodeCheck = null; } }, 'dryer: node --check non riuscito per src/a.cjs (null)');
});

function pairCase(opts = {}) {
  const probe = makeRepo(V2_OUTPUTS);
  const id = pairOf(probe, PAIR_CAND).id;
  return { id, opts: { cands: [PAIR_CAND], motivate: [id], ...opts } };
}

test('DR5-DR9: una coppia toccata e motivata, citata nell handoff, passa', () => {
  const { opts } = pairCase();
  const ctx = readyV2(opts);
  assert.deepEqual(verdictV2(ctx), { ok: true, reasons: [] });
});

test('DR5: coppia sotto soglia o non toccata non e attesa; coppia in file nuovo e toccata', () => {
  const low = { score: 0.79, l: ['src/a.cjs.ts', 6, 8], r: ['src/b.cjs.ts', 2, 4] };
  assert.deepEqual(verdictV2(readyV2({ cands: [low] })), { ok: true, reasons: [] });
  const untouched = { skip: true, score: 1, l: ['src/a.cjs.ts', 2, 4], r: ['src/a.cjs.ts', 14, 14] };
  assert.deepEqual(verdictV2(readyV2({ cands: [untouched] })), { ok: true, reasons: [] });
  const atLimit = { score: 0.8, l: ['src/a.cjs.ts', 6, 8], r: ['src/b.cjs.ts', 2, 4] };
  const id = pairOf(makeRepo(V2_OUTPUTS), atLimit).id;
  assert.deepEqual(verdictV2(readyV2({ cands: [atLimit], motivate: [id] })), { ok: true, reasons: [] });
  const outside = { skip: true, score: 1, l: ['other/x.ts', 1, 3], r: ['other/y.ts', 1, 3] };
  assert.deepEqual(verdictV2(readyV2({ cands: [outside] })), { ok: true, reasons: [] });
});

test('DR8.5: coppie ricalcolate diverse da dry.pairs', () => {
  const ids = pairCase();
  rejects({ cands: [PAIR_CAND], motivate: [ids.id], tweak: (q) => { q.dry.pairs = []; } }, `dry.pairs: coppia toccata ${ids.id} (src/a.cjs:6-8 / src/b.cjs:2-4) assente dalla ricevuta`);
  rejects({ motivate: [], tweak: (q) => { q.dry.pairs = [({ id: 'abc', score: 1, touched: true, left: { file: 'a', start: 1, end: 2, sha256: 'x' }, right: { file: 'b', start: 1, end: 2, sha256: 'y' } })]; } }, 'dry.pairs: coppia abc non risulta toccata da dry.edn e review.json');
});

test('DR8.6: sha256 di un lato soggetto diverso dalle righe correnti', () => {
  const { opts } = pairCase();
  rejects({ ...opts, tweak: (q) => { q.dry.pairs[0].left.sha256 = 'f'.repeat(64); } }, 'sha256 del lato src/a.cjs:6-8 diverso dalle righe correnti');
});

test('DR8.7: coppia toccata senza equivalente motivato respinta', () => {
  const { id } = pairCase();
  rejects({ cands: [PAIR_CAND], motivate: [] }, `dry.pairs: coppia toccata ${id} senza equivalente motivato in review.json`);
});

test('DR8.8: un canarino in dry.pairs respinto', () => {
  const { opts } = pairCase();
  rejects({ ...opts, tweak: (q) => { q.dry.pairs[0].right.file = '__caronte_canary__.ts'; } }, 'contiene un canarino');
  rejects({ ...opts, tweak: (q) => { q.dry.pairs[0].right.start = 999; q.dry.pairs[0].right.end = 1000; } }, 'contiene un canarino');
});

test('DR8.8: un canarino nel dry.edn non genera coppia attesa', () => {
  const canary = { skip: true, score: 1, l: ['src/a.cjs.ts', 6, 8], r: ['src/b.cjs.ts', 500, 510] };
  assert.deepEqual(verdictV2(readyV2({ cands: [canary] })), { ok: true, reasons: [] });
  const named = { score: 1, l: ['src/a.cjs.ts', 6, 8], r: ['__caronte_canary__.ts', 1, 3] };
  assert.deepEqual(verdictV2(readyV2({ cands: [named] })), { ok: true, reasons: [] });
});

test('DR9: handoff non dichiarato, riga mancante o con conteggi errati, id non citato', () => {
  const noHandoff = readyV2({ outputs: OUTPUTS });
  const r = verdictV2(noHandoff);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes('handoff.md non dichiarato'));
  rejects({ handoff: '# nulla\n' }, `${HANDOFF}: riga attesa assente: Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log `);
  rejects({ handoff: 'Dryer: 0 coppie toccate, 0 motivate, 3 non toccate, log 000000000000\n' }, 'riga attesa assente');
  rejects({ handoff: '  Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log 000000000000\n' }, 'riga attesa assente');
  const { id, opts } = pairCase();
  const edn = sha(ednOf([PAIR_CAND])).slice(0, 12);
  rejects({ ...opts, handoff: `Dryer: 1 coppie toccate, 1 motivate, 0 non toccate, log ${edn}\n` }, `${HANDOFF}: non cita la coppia ${id}`);
  rejects({ ...opts, handoff: `Dryer: 1 coppie toccate, 0 motivate, 0 non toccate, log ${edn}\n${id}\n` }, 'riga attesa assente');
  assert.deepEqual(verdictV2(readyV2({ ...opts, handoff: `Dryer: 1 coppie toccate, 1 motivate, 0 non toccate, log ${edn}\n${id}\n` })), { ok: true, reasons: [] });
});

test('DR9: con zero coppie la riga Dryer e comunque richiesta e, valida, passa', () => {
  assert.deepEqual(verdictV2(readyV2()), { ok: true, reasons: [] });
  const ctx = readyV2({ handoff: '' });
  assert.ok(has(verdictV2(ctx), 'riga attesa assente'));
  const ctx2 = readyV2();
  fs.rmSync(path.join(ctx2.root, HANDOFF));
  assert.ok(has(verdictV2(ctx2), `${HANDOFF}: file mancante`));
});

test('DR9: in modalita --plan l handoff non e richiesto, il resto di v2 si', () => {
  const root = makeRepo();
  writePlan(root);
  qr.review(root, null, { plan: PLAN_ID, spawn: fakeSpawn() });
  const dir = path.dirname(planOut(root));
  const toolsDir = makeTools();
  writeV2(root, dir, {});
  const ok = qr.check(root, null, undefined, { plan: PLAN_ID, spawn: fakeSpawn(), toolsDir });
  assert.deepEqual(ok, { ok: true, reasons: [] });
  writeV2(root, dir, { tweak: (q) => { q.dry.threshold = 0.9; } });
  const bad = qr.check(root, null, undefined, { plan: PLAN_ID, spawn: fakeSpawn(), toolsDir });
  assert.ok(has(bad, 'dry.threshold 0.9 maggiore del massimo 0.8'));
});

test('DR10: ogni estensione SUPPORTED senza canarino e respinta, le altre richiedono analyzed', () => {
  const unproven = [...qr.SUPPORTED].filter((e) => !qr.DRY_EXT.has(e));
  assert.deepEqual(unproven.sort(), ['.go', '.java', '.rs']);
  for (const ext of unproven) assert.deepEqual(qr.dryAnalyzedReasons([`x/f${ext}`], { analyzed: [{ file: `x/f${ext}`, canary: true, nodeCheck: 0 }] }), [`dryer: lettura non provabile per ${ext}`]);
  for (const ext of qr.DRY_EXT) {
    const f = `x/f${ext}`;
    assert.deepEqual(qr.dryAnalyzedReasons([f], { analyzed: [] }), [`dryer: ${f} assente da dry.analyzed`]);
    assert.deepEqual(qr.dryAnalyzedReasons([f], { analyzed: [{ file: f, canary: true, nodeCheck: ['.js', '.cjs', '.mjs'].includes(ext) ? 0 : null }] }), []);
  }
});

test('v2 lines: ogni riga della funzione toccata deve stare nell unione degli intervalli', () => {
  const lines = (q, l) => { Object.assign(mutOf(q), { mode: 'lines', lines: l }); };
  const ok = (l) => assert.deepEqual(verdictV2(readyV2({ tweak: (q) => lines(q, l) })), { ok: true, reasons: [] });
  ok([[6, 8], [9, 15]]);
  ok([[6, 8], [10, 11], [12, 15]]);
  ok([6, 7, 8, 10, 11, 12, 13, 14, 15]);
  ok([[10, 15], [6, 8], [1, 2]]);
  const holeOuter = 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines';
  rejects({ tweak: (q) => lines(q, [[6, 8], [10, 12], [14, 15]]) }, holeOuter);
  rejects({ tweak: (q) => lines(q, [[6, 8], [11, 15]]) }, holeOuter);
  rejects({ tweak: (q) => lines(q, [[6, 8], [10, 14]]) }, holeOuter);
  rejects({ tweak: (q) => lines(q, [[6, 8], [10, 14]]) }, 'src/a.cjs: funzione toccata outer');
  rejects({ tweak: (q) => lines(q, [6, 7, 8, 10, 11, 13, 14, 15]) }, 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[7, 8], [10, 15]]) }, 'src/a.cjs: funzione toccata target (righe 6-8) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[6, 7], [10, 15]]) }, 'src/a.cjs: funzione toccata target (righe 6-8) fuori da lines');
});

test('check accetta solo le versioni 1 e 2 della ricevuta', () => {
  for (const v of [3, '2', '1', 0, null, undefined]) {
    const ctx = readyV2({ tweak: (q) => { if (v === undefined) delete q.version; else q.version = v; } });
    assert.deepEqual(verdictV2(ctx).reasons, [`versione della ricevuta non supportata: ${v}`]);
  }
  const v1 = ready();
  assert.equal(verdict(v1.root).ok, true);
});

test('v2 I12: selected unito a excluded coincide con i test del testCommand', () => {
  const both = (q) => ['src/a.cjs', 'src/b.cjs'].map((r) => mutOf(q, r));
  const cmd = (q, c) => { q.testCommand = c; both(q).forEach((m) => { m.command = c; }); };
  const set = (q, sel, exc) => both(q).forEach((m) => { m.tests = { selected: sel, excluded: exc }; });
  const twoCmd = (q) => cmd(q, 'node --test --test-reporter=spec tests/a.test.cjs tests/b.test.cjs');
  assert.deepEqual(verdictV2(readyV2({ tweak: (q) => { twoCmd(q); set(q, ['tests/a.test.cjs'], ['tests/b.test.cjs']); } })), { ok: true, reasons: [] });
  rejects({ tweak: (q) => { twoCmd(q); set(q, ['tests/a.test.cjs'], []); } }, 'src/a.cjs: test del testCommand assenti da selected ed excluded: tests/b.test.cjs');
  rejects({ tweak: (q) => set(q, ['tests/a.test.cjs', 'tests/x.test.cjs'], []) }, 'src/a.cjs: test estranei al testCommand: tests/x.test.cjs');
  rejects({ tweak: (q) => set(q, ['tests/a.test.cjs'], ['tests/y.test.cjs']) }, 'src/a.cjs: test estranei al testCommand: tests/y.test.cjs');
  rejects({ tweak: (q) => set(q, [], []) }, 'src/a.cjs: test del testCommand assenti da selected ed excluded: tests/a.test.cjs');
});

test('v2: forms vuoto e conteggi non interi respinti', () => {
  rejects({ tweak: (q) => { mutOf(q).forms = []; } }, 'src/a.cjs: mutation.forms vuoto con sites > 0');
  for (const k of ['sites', 'killed', 'survived', 'uncovered', 'executed']) {
    for (const bad of ['8', undefined, -1, 1.5, null]) {
      rejects({ tweak: (q) => { if (bad === undefined) delete mutOf(q)[k]; else mutOf(q)[k] = bad; } }, `src/a.cjs: mutation.${k} non intero o negativo`);
    }
  }
  for (const k of ['sites', 'killed', 'survived', 'uncovered']) {
    for (const bad of ['2', undefined, -1, 0.5]) {
      rejects({ tweak: (q) => { const f = mutOf(q).forms[1]; if (bad === undefined) delete f[k]; else f[k] = bad; } }, `src/a.cjs: ${'target'} ${k} non intero o negativo`);
    }
  }
  const empty = readyV2({ tweak: (q) => { const m = mutOf(q); m.forms = []; m.sites = 0; m.killed = 0; m.executed = 0; } });
  assert.deepEqual(verdictV2(empty), { ok: true, reasons: [] });
});

test('parseDryEdn: atomi, stringhe con escape e documenti incompleti o malformati', () => {
  const side = '{:file "a.js.ts" :start-line 1 :end-line 2}';
  const lang = (v) => qr.parseDryEdn(`{:candidates [{:score 1 :language ${v} :left ${side} :right ${side}}]}`)[0].language;
  assert.equal(lang('nil'), null);
  assert.equal(lang('true'), true);
  assert.equal(lang('false'), false);
  assert.equal(lang('-12'), -12);
  assert.equal(lang('3.5'), 3.5);
  assert.equal(lang('+7'), 7);
  assert.equal(lang('1x'), '1x');
  assert.equal(lang(':javascript'), ':javascript');
  assert.equal(lang('sym'), 'sym');
  assert.equal(lang('"a\\nb\\tc\\rd\\"e\\\\f\\qg"'), 'a\nb\tc\rd"e\\f' + 'qg');
  const score = qr.parseDryEdn(`{:candidates [{:score -0.25 :left ${side} :right ${side}}]}`)[0].score;
  assert.equal(score, -0.25);
  assert.throws(() => qr.parseDryEdn(''), /^Error: EDN incompleto$/);
  assert.throws(() => qr.parseDryEdn('   ; solo commento'), /EDN incompleto/);
  assert.throws(() => qr.parseDryEdn('{:candidates [{:a 1'), /EDN incompleto/);
  assert.throws(() => qr.parseDryEdn('{:candidates [1 2'), /EDN incompleto/);
  assert.throws(() => qr.parseDryEdn('{:candidates [}'), /EDN: } inatteso/);
  assert.throws(() => qr.parseDryEdn('{:candidates [] :k}'), /EDN: mappa con numero dispari di elementi/);
  assert.throws(() => qr.parseDryEdn('}'), /EDN: } inatteso/);
});

test('v2 lines: intervalli malformati respinti', () => {
  const m = 'src/a.cjs: mutation.lines mancante o non valido con modalità lines';
  for (const bad of [[[6]], [[6, 8, 9]], [[6, 'x']], ['a'], [[6.5, 8]], 'x', [null]]) {
    rejects({ tweak: (q) => { Object.assign(mutOf(q), { mode: 'lines', lines: bad }); } }, m);
  }
});

// ---------------------------------------------------------------------------
// Mutanti sopravvissuti: test di comportamento mirati
// ---------------------------------------------------------------------------
const okV2 = (opts) => assert.deepEqual(verdictV2(readyV2(opts)), { ok: true, reasons: [] });
const candIds = (cands) => {
  const probe = makeRepo(V2_OUTPUTS);
  return cands.map((c) => pairOf(probe, c).id);
};
const sideOfCand = (file, start, end) => [`${file}.ts`, start, end];

test('isNum: un punteggio EDN non finito non e un numero', () => {
  const side = '{:file "a.js.ts" :start-line 1 :end-line 2}';
  const parse = (score) => qr.parseDryEdn(`{:candidates [{:score ${score} :left ${side} :right ${side}}]}`);
  assert.equal(parse('0.5')[0].score, 0.5);
  assert.throws(() => parse('1e999'), /EDN: candidato senza :score/);
  assert.throws(() => parse('-1e999'), /EDN: candidato senza :score/);
  assert.throws(() => parse('"0.5"'), /EDN: candidato senza :score/);
});

test('hits: un lato che tocca una riga modificata solo al bordo e toccato', () => {
  for (const [l, r] of [[[5, 7], [2, 4]], [[7, 9], [2, 4]], [[2, 4], [10, 12]], [[2, 4], [12, 14]]]) {
    const c = { score: 0.9, l: sideOfCand('src/a.cjs', ...l), r: sideOfCand('src/a.cjs', ...r) };
    const [id] = candIds([c]);
    okV2({ cands: [c], motivate: [id] });
  }
});

test('expectedPairs: basta un solo lato toccato perche la coppia sia attesa', () => {
  const leftOnly = { score: 0.9, l: sideOfCand('src/a.cjs', 6, 8), r: sideOfCand('src/a.cjs', 2, 4) };
  const rightOnly = { score: 0.9, l: sideOfCand('src/a.cjs', 2, 4), r: sideOfCand('src/a.cjs', 6, 8) };
  for (const c of [leftOnly, rightOnly]) {
    const [id] = candIds([c]);
    okV2({ cands: [c], motivate: [id] });
    rejects({ cands: [c], motivate: [] }, `dry.pairs: coppia toccata ${id} senza equivalente motivato in review.json`);
    rejects({ cands: [c], motivate: [id], tweak: (q) => { q.dry.pairs = []; } }, `dry.pairs: coppia toccata ${id}`);
  }
});

test('canarySide: un lato che inizia sull ultima riga del file non e un canarino', () => {
  const last = { score: 0.9, l: sideOfCand('src/a.cjs', 15, 15), r: sideOfCand('src/b.cjs', 2, 4) };
  const [id] = candIds([last]);
  okV2({ cands: [last], motivate: [id] });
  const past = { skip: true, score: 0.9, l: sideOfCand('src/a.cjs', 16, 16), r: sideOfCand('src/b.cjs', 2, 4) };
  okV2({ cands: [past] });
});

test('defaultToolsDir: senza toolsDir esplicito si usa UB_TOOLS_DIR', () => {
  const toolsDir = makeTools();
  const root = makeRepo(V2_OUTPUTS);
  const args = { root, source: 'src/a.cjs', tests: ['tests/a.test.cjs'], command: TEST_CMD, timeoutFactor: 2 };
  const saved = process.env.UB_TOOLS_DIR;
  try {
    process.env.UB_TOOLS_DIR = toolsDir;
    const viaEnv = qr.fingerprint(args);
    assert.notEqual(viaEnv, null);
    assert.deepEqual(viaEnv, qr.fingerprint({ ...args, toolsDir }));
    process.env.UB_TOOLS_DIR = path.join(root, 'assente');
    assert.equal(qr.fingerprint(args), null);
  } finally {
    if (saved === undefined) delete process.env.UB_TOOLS_DIR; else process.env.UB_TOOLS_DIR = saved;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(toolsDir, { recursive: true, force: true });
  }
});

test('mutatorDigest: cartella senza file .py o con un .py illeggibile rende l impronta non ricalcolabile', () => {
  const root = makeRepo(V2_OUTPUTS);
  const args = { root, source: 'src/a.cjs', tests: ['tests/a.test.cjs'], command: TEST_CMD, timeoutFactor: 2 };
  const dirs = [];
  try {
    const empty = mkTmp('qr-tools-');
    dirs.push(empty);
    fs.mkdirSync(path.join(empty, 'mutator', 'src', 'mutator'), { recursive: true });
    put(empty, 'mutator/src/mutator/readme.txt', 'x\n');
    assert.equal(qr.fingerprint({ ...args, toolsDir: empty }), null);
    const broken = makeTools();
    dirs.push(broken);
    fs.mkdirSync(path.join(broken, 'mutator', 'src', 'mutator', 'x.py'));
    assert.equal(qr.fingerprint({ ...args, toolsDir: broken }), null);
    const good = makeTools();
    dirs.push(good);
    assert.notEqual(qr.fingerprint({ ...args, toolsDir: good }), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
});

test('selectedOf: tests senza selected valido equivale a nessun test selezionato', () => {
  for (const bad of [{ excluded: [] }, { selected: 'tests/a.test.cjs', excluded: [] }, { selected: null, excluded: [] }]) {
    const ctx = readyV2({ tweak: (q, c) => { mutOf(q).tests = bad; incremental(q, c); mutOf(q).tests = bad; } });
    const r = verdictV2(ctx);
    assert.ok(has(r, 'mutation.tests deve avere selected ed excluded come array'), JSON.stringify(r.reasons));
    assert.ok(has(r, 'impronta ricalcolata diversa (tests)'), JSON.stringify(r.reasons));
  }
});

test('covers: gli intervalli di lines non devono essere ordinati e un intervallo largo copre quelli annidati', () => {
  const lines = (q, l) => { Object.assign(mutOf(q), { mode: 'lines', lines: l }); };
  for (const l of [[[1, 20], [10, 12]], [[10, 12], [1, 20]], [[10, 12], [6, 8], [1, 20]], [[12, 15], [6, 8], [10, 11]], [[10, 15], [6, 9]]]) {
    okV2({ tweak: (q) => lines(q, l) });
  }
  rejects({ tweak: (q) => lines(q, [[10, 15], [1, 5]]) }, 'src/a.cjs: funzione toccata target (righe 6-8) fuori da lines');
  rejects({ tweak: (q) => lines(q, [[12, 15], [6, 8]]) }, 'src/a.cjs: funzione toccata outer (righe 10-15) fuori da lines');
});

test('sumReasons: la somma killed+survived+uncovered conta tutti i termini con segno positivo', () => {
  const split = (q, k, s, u) => Object.assign(mutOf(q).forms[1], { sites: k + s + u, killed: k, survived: s, uncovered: u });
  okV2({ tweak: (q) => { split(q, 3, 2, 1); } });
  okV2({ tweak: (q) => { split(q, 0, 2, 4); } });
  okV2({ tweak: (q) => { split(q, 4, 1, 0); } });
  rejects({ tweak: (q) => { split(q, 3, 2, 1); mutOf(q).forms[1].sites = 4; } }, 'src/a.cjs: target killed+survived+uncovered diverso da sites');
  rejects({ tweak: (q) => { split(q, 3, 2, 1); mutOf(q).forms[1].sites = 2; } }, 'src/a.cjs: target killed+survived+uncovered diverso da sites');
});

test('formsReasons: con una sola funzione in forms il vuoto non viene segnalato', () => {
  const only = (q) => { const m = mutOf(q); m.forms = [form('target', 6, 8)]; m.sites = 2; m.killed = 2; m.executed = 2; };
  okV2({ tweak: only });
  const r = verdictV2(readyV2({ tweak: (q) => { only(q); mutOf(q).sites = 0; } }));
  assert.ok(!has(r, 'forms vuoto'), JSON.stringify(r.reasons));
});

test('reuse test-prefix: test rimosso dall impronta corrente e file di uguale lunghezza', () => {
  const prefix = (extra) => (q, c) => reuse(q, c, 'test-prefix', (prev) => { Object.assign(prev.tests, extra(c)); return prev; });
  const full = (c) => {
    const t = read(c.root, 'tests/a.test.cjs');
    return { 'tests/a.test.cjs': { size: t.length, sha256: sha(t) } };
  };
  okV2({ tweak: prefix(full) });
  const other = (c) => {
    put(c.root, 'tests/b.test.cjs', 'abc\n');
    return { 'tests/b.test.cjs': { size: 2, sha256: sha(Buffer.from('ab')) } };
  };
  rejects({ tweak: prefix(other) }, 'src/a.cjs: test tests/b.test.cjs rimosso, reuse test-prefix non ammesso');
  const gone = () => ({ 'tests/gone.test.cjs': { size: 1, sha256: 'a'.repeat(64) } });
  rejects({ tweak: prefix(gone) }, 'src/a.cjs: test tests/gone.test.cjs rimosso, reuse test-prefix non ammesso');
});

test('parseDryEdn: un lato con un campo non valido e respinto, uno valido no', () => {
  const ok = '{:file "a.js.ts" :start-line 1 :end-line 2}';
  const parse = (left, right = ok) => qr.parseDryEdn(`{:candidates [{:score 1 :left ${left} :right ${right}}]}`);
  const bad = ['5', 'nil', '[1 2]', '{:file 5 :start-line 1 :end-line 2}', '{:start-line 1 :end-line 2}', '{:file "a" :start-line "1" :end-line 2}',
    '{:file "a" :start-line 1.5 :end-line 2}', '{:file "a" :end-line 2}', '{:file "a" :start-line 1 :end-line "2"}', '{:file "a" :start-line 1}'];
  for (const b of bad) {
    assert.throws(() => parse(b), /EDN: lato di coppia non valido/, b);
    assert.throws(() => parse(ok, b), /EDN: lato di coppia non valido/, b);
  }
  assert.deepEqual(parse(ok)[0].left, { file: 'a.js', start: 1, end: 2 });
});

test('dry.pairs: ogni campo di un lato deve essere del tipo giusto', () => {
  const { id, opts } = pairCase();
  const m = 'dry.pairs mancante o di tipo errato';
  assert.deepEqual(verdictV2(readyV2(opts)), { ok: true, reasons: [] });
  for (const side of ['left', 'right']) {
    const mutate = (fn) => ({ ...opts, tweak: (q) => fn(q.dry.pairs[0][side]) });
    rejects({ ...opts, tweak: (q) => { q.dry.pairs[0][side] = null; } }, m);
    rejects({ ...opts, tweak: (q) => { q.dry.pairs[0][side] = 5; } }, m);
    rejects({ ...opts, tweak: (q) => { q.dry.pairs[0][side] = [1]; } }, m);
    rejects(mutate((s) => { s.file = 5; }), m);
    rejects(mutate((s) => { delete s.file; }), m);
    rejects(mutate((s) => { s.start = '1'; }), m);
    rejects(mutate((s) => { s.start = 1.5; }), m);
    rejects(mutate((s) => { s.end = '2'; }), m);
    rejects(mutate((s) => { delete s.end; }), m);
    rejects(mutate((s) => { s.sha256 = 5; }), m);
    rejects(mutate((s) => { delete s.sha256; }), m);
  }
  assert.ok(id);
});

test('formsReasons: forms vuoto respinto solo con sites > 0', () => {
  const vuoto = 'mutation.forms vuoto con sites > 0';
  const one = (q) => Object.assign(mutOf(q), { forms: [], sites: 1, killed: 1, survived: 0, uncovered: 0, executed: 1 });
  rejects({ tweak: one }, `src/a.cjs: ${vuoto}`);
  const zero = (q) => Object.assign(mutOf(q), { forms: [], sites: 0, killed: 0, survived: 0, uncovered: 0, executed: 0 });
  assert.ok(!has(verdictV2(readyV2({ tweak: zero })), vuoto));
});
