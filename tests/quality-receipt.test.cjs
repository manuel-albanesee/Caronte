'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');

const DIR = '.icm/r/02';
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function put(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

const read = (root, rel) => fs.readFileSync(path.join(root, rel));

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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-'));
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
function writeReceipt(root, mutate = () => {}) {
  put(root, `${DIR}/output/logs/crapper.log`, 'crapper\n');
  put(root, `${DIR}/output/logs/mutator.log`, 'mutator\n');
  put(root, `${DIR}/output/logs/lcov.info`, 'SF:src/a.cjs\nend_of_record\nSF:src/b.cjs\nend_of_record\n');
  const logSha = (n) => sha(read(root, `${DIR}/output/logs/${n}`));
  const q = {
    version: 1,
    testCommand: 'node --test tests/a.test.cjs',
    files: ['src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'].map((p) => ({ path: p, sha256: qr.sha256Text(read(root, p)) })),
    coverage: { log: `${DIR}/output/logs/lcov.info`, sha256: logSha('lcov.info') },
    tools: {
      crapper: { exit: 0, log: `${DIR}/output/logs/crapper.log`, logSha256: logSha('crapper.log') },
      mutator: { exit: 0, log: `${DIR}/output/logs/mutator.log`, logSha256: logSha('mutator.log') },
    },
    crap: CRAP.map((c) => ({ ...c })),
    survivors: [],
    uncovered: [],
  };
  mutate(q);
  put(root, `${DIR}/output/quality.json`, JSON.stringify(q));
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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-'));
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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-'));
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
