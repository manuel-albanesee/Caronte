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

test('check --plan: solo i test node contano e senza test node il piano e respinto', () => {
  const { root } = planReady({ tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'x' }, { runner: 'pytest', file: 'tests/t.py', because: 'y' }] });
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID, '--tests', 'tests/t.py']).status, 1);
  assert.equal(runMain(root, ['check', '--plan', PLAN_ID]).status, 0);
  writePlan(root, { tests: [{ runner: 'pytest', file: 'tests/t.py', because: 'y' }] });
  const none = runMain(root, ['check', '--plan', PLAN_ID]);
  assert.equal(none.status, 1);
  assert.match(none.text, /nessun test node nel piano/);
  writePlan(root, { tests: undefined });
  assert.match(runMain(root, ['check', '--plan', PLAN_ID]).text, /nessun test node nel piano/);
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
  const holder = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-wt-'));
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

const mutDoc = (source, ns, forms) => `{:version 1 :tested-at "${new Date().toISOString()}" :source "${source}" :namespace "${ns}" :outcomes {} :forms [${forms.map(([n, s, e]) => `{:id "defn/${n}" :kind "defn" :file "x" :line ${s} :end-line ${e} :hash "h" :killed 1 :survived 0 :uncovered 0 :sites 1}`).join(' ')}]}`;
const crapEdn = (entries) => `{:entries [${entries.map(([n, ns, c]) => `{:name "${n}", :namespace "${ns}", :complexity 1, :coverage 1.0, :crap ${c}.0}`).join(' ')}]}`;

// Esegue il vero ub-quality con tool finti che producono lcov, crap e mutazioni coerenti col repository.
function realUbQuality(root, qualityDir) {
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-tools-'));
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(tools, t));
  const spawn = (cmd) => {
    if (cmd === process.execPath) {
      put(root, 'coverage/lcov.info', `SF:${root}/src/a.cjs\nend_of_record\nSF:${root}/src/b.cjs\nend_of_record\n`);
    } else if (path.basename(cmd) === 'crapper') {
      put(root, '.metrics/crap.edn', crapEdn([['oldFn', 'src.a', 1], ['target', 'src.a', 2], ['outer', 'src.a', 3], ['inner', 'src.a', 2], ['b', 'src.b', 2]]));
    } else if (path.basename(cmd) === 'mutator') {
      put(root, '.metrics/mutate/src.a.edn', mutDoc('src/a.cjs', 'src.a', [['oldFn', 2, 4], ['target', 6, 8], ['outer', 10, 15], ['inner', 11, 13]]));
      put(root, '.metrics/mutate/src.b.edn', mutDoc('src/b.cjs', 'src.b', [['b', 2, 4]]));
    }
    return { status: 0, stdout: '' };
  };
  const lines = [];
  try {
    const status = ubq.main(['--run', '--receipt', qualityDir, '--test-command', 'node --test tests/a.test.cjs', 'src/a.cjs', 'src/b.cjs', 'tests/a.test.cjs'],
      { UB_TOOLS_DIR: tools }, (s) => lines.push(s), { spawn, platform: 'linux', exists: () => true, root });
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
