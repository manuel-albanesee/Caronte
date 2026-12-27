'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');
const { writeLint } = require('./helpers/lint-fixture.cjs');
const rules = require('../.claude/routing/rules.cjs');

const DIR = '.icm/r/02';
const TMP_DIRS = [];
test.after(() => {
  for (const d of TMP_DIRS) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function put(root, rel, text) {
  fs.mkdirSync(path.dirname(path.resolve(root, rel)), { recursive: true });
  fs.writeFileSync(path.resolve(root, rel), text);
}

const read = (root, rel) => fs.readFileSync(path.resolve(root, rel));
const FN = (n) => `'use strict';\nfunction target() {\n  return ${n};\n}\n`;
const TEST_SRC = "'use strict';\n";
// Cartella del mutator finto: serve all'impronta.
function makeTools() {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-tools-')));
  TMP_DIRS.push(dir);
  put(dir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  return dir;
}
const has = (r, text) => r.reasons.some((x) => x.includes(text));

// Spawn finto: registra gli argomenti dei test, il resto passa a git vero.
const DIFFS = new Map();
// Le differenze `git diff --no-index` dipendono solo dal contenuto dei due file: si calcolano una volta.
function cachedDiff(cmd, args, opts) {
  const [a, b] = args.slice(-2);
  const key = `${fs.readFileSync(a, 'utf8')}\0${fs.readFileSync(b, 'utf8')}`;
  if (!DIFFS.has(key)) DIFFS.set(key, spawnSync(cmd, args, opts));
  return DIFFS.get(key);
}

function recorder(status = 0) {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    if (cmd === 'git' && args.includes('--no-index')) return cachedDiff(cmd, args, opts);
    if (cmd !== process.execPath) return spawnSync(cmd, args, opts);
    calls.push(args);
    return { status };
  };
  return { calls, spawn };
}

function installRunner(root, runner, version = '1.0.0') {
  const { bin, pkg } = rules.RUNNERS[runner];
  put(root, bin, '// finto\n');
  put(root, `node_modules/${pkg}/package.json`, JSON.stringify({ name: pkg, version }));
}

const TEMPLATES = new Map();
// Il repository di partenza si costruisce una volta per forma e poi si copia (git init e commit costano).
function makeRepo(ext, extraOutputs = []) {
  const key = `${ext}|${extraOutputs.join(',')}`;
  if (!TEMPLATES.has(key)) TEMPLATES.set(key, buildRepo(ext, extraOutputs));
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-')));
  TMP_DIRS.push(root);
  fs.cpSync(TEMPLATES.get(key), root, { recursive: true });
  return root;
}

function buildRepo(ext, extraOutputs) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-')));
  TMP_DIRS.push(root);
  git(root, 'init', '-q');
  const outputs = [`src/a.${ext}`, `tests/a.test.${ext}`, '.icm/r/02/output/note.md', ...extraOutputs];
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '02', contract: `${DIR}/CONTEXT.md`, inputs: [], outputs }] }));
  put(root, `src/a.${ext}`, FN(1));
  put(root, `tests/a.test.${ext}`, TEST_SRC);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  put(root, `src/a.${ext}`, FN(2));
  put(root, `tests/a.test.${ext}`, `${TEST_SRC}// nuovo\n`);
  put(root, '.icm/r/02/output/note.md', 'nota\n');
  return root;
}

// Ricevuta v1 coerente con i file correnti; `extra` aggiunge o sostituisce campi.
function writeReceipt(root, ext, testCommand, extra = {}) {
  const logs = `${DIR}/output/logs`;
  put(root, `${logs}/crapper.log`, 'crapper\n');
  put(root, `${logs}/mutator.log`, 'mutator\n');
  put(root, `${logs}/lcov.info`, `SF:src/a.${ext}\nend_of_record\n`);
  const tool = (n) => ({ exit: 0, log: `${logs}/${n}.log`, logSha256: sha(read(root, `${logs}/${n}.log`)) });
  const q = {
    version: 1,
    testCommand,
    files: [`src/a.${ext}`, `tests/a.test.${ext}`].map((p) => ({ path: p, sha256: qr.sha256Text(read(root, p)) })),
    coverage: { log: `${logs}/lcov.info`, sha256: sha(read(root, `${logs}/lcov.info`)) },
    tools: { crapper: tool('crapper'), mutator: tool('mutator') },
    crap: [{ file: `src/a.${ext}`, name: 'target', line: 2, endLine: 4, crap: 3 }],
    survivors: [],
    uncovered: [],
    ...extra,
  };
  put(root, `${DIR}/output/quality.json`, JSON.stringify(q));
  return q;
}

function ready(ext, runner, extra = {}, extraOutputs = []) {
  const root = makeRepo(ext, extraOutputs);
  const rec = recorder();
  qr.review(root, DIR, { spawn: rec.spawn });
  const testFile = `tests/a.test.${ext}`;
  const cmd = runner === 'node' ? `node --test ${testFile}` : `${rules.RUNNERS[runner].prefix.join(' ')} ${testFile}`;
  if (runner !== 'node') installRunner(root, runner);
  writeReceipt(root, ext, cmd, extra);
  return { root, testFile };
}

const verdict = (ctx, rec) => qr.check(ctx.root, DIR, [ctx.testFile], { spawn: rec.spawn });

test('C12: ricevuta node con soli .js accettata e impronta senza chiave runner', () => {
  const ctx = ready('js', 'node');
  const rec = recorder();
  assert.deepEqual(verdict(ctx, rec), { ok: true, reasons: [] });
  assert.equal(rec.calls[0].includes('--test'), true);
  const fp = qr.fingerprint({ root: ctx.root, source: 'src/a.js', tests: [ctx.testFile], command: 'c', timeoutFactor: 2, toolsDir: makeTools(), runner: 'node' });
  const keys = fp ? Object.keys(fp) : [];
  assert.deepEqual(keys, ['mutator', 'source', 'command', 'node', 'timeoutFactor', 'tests', 'deps']);
});

test('C12b: typecheck, tutte le vie di accettazione e rifiuto', () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-tc-')));
  TMP_DIRS.push(root);
  put(root, 'tc.log', 'ok\n');
  const okTc = { command: 'tsc --noEmit', exit: 0, errors: { plan: 0, other: 2 }, log: 'tc.log', logSha256: sha(read(root, 'tc.log')) };
  const skipped = { skipped: 'tsconfig.json assente' };
  const run = (typecheck, tsconfig = false, version = 1) => {
    const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-tc-')));
    TMP_DIRS.push(dir);
    put(dir, 'tc.log', 'ok\n');
    if (tsconfig) put(dir, 'tsconfig.json', '{}');
    const quality = { version };
    if (typecheck !== undefined) quality.typecheck = typecheck;
    return { reasons: qr.typecheckReasons(dir, quality, ['src/a.mts']) };
  };
  assert.equal(has(run(skipped), 'typecheck'), false);
  assert.equal(has(run(okTc), 'typecheck'), false);
  assert.equal(has(run(undefined, true), 'typecheck mancante'), false);
  assert.equal(has(run(undefined, false, 2), 'typecheck mancante'), false);
  assert.equal(has(run(undefined, true, 2), 'typecheck mancante: rigenera la ricevuta'), true);
  assert.equal(has(run(skipped, true), 'tsconfig.json esiste'), true);
  assert.equal(has(run({ skipped: 'altro' }), 'skipped non valido'), true);
  assert.equal(has(run({ ...okTc, errors: { plan: 3, other: 0 } }), '3 errori'), true);
  assert.equal(has(run({ ...okTc, logSha256: 'x' }), 'sha256 del log diverso'), true);
  assert.equal(has(run({ ...okTc, log: 'assente.log' }), 'log mancante'), true);
  assert.equal(has(run({ command: 'tsc' }), 'typecheck non valido'), true);
  assert.equal(has(run('x'), 'deve essere un oggetto'), true);
  // Integrazione per via di check: una che accetta, una che rifiuta.
  const acc = ready('mts', 'node', { typecheck: skipped });
  assert.equal(has(verdict(acc, recorder()), 'typecheck'), false);
  const q = JSON.parse(read(acc.root, `${DIR}/output/quality.json`));
  put(acc.root, `${DIR}/output/quality.json`, JSON.stringify({ ...q, typecheck: { skipped: 'altro' } }));
  assert.equal(has(verdict(acc, recorder()), 'skipped non valido'), true);
});

for (const runner of ['vitest', 'jest']) {
  test(`C13: ricevuta ${runner}, check lancia il runner giusto, prerequisiti e fallimento${runner === 'vitest' ? '' : ' (jest)'}`, () => {
    const ctx = ready('js', runner);
    const rec = recorder();
    assert.deepEqual(verdict(ctx, rec), { ok: true, reasons: [] });
    assert.deepEqual(rec.calls, [[...rules.RUNNERS[runner].prefix.slice(1), ctx.testFile]]);
    assert.equal(rec.calls[0].includes('--test'), false);
    fs.rmSync(path.join(ctx.root, 'node_modules'), { recursive: true });
    const none = recorder();
    assert.equal(has(verdict(ctx, none), `${runner} non trovato`), true);
    assert.equal(none.calls.length, 0);
    installRunner(ctx.root, runner);
    const bad = verdict(ctx, recorder(1));
    assert.equal(has(bad, `${runner} fallito (exit 1)`), true);
    assert.equal(has(bad, 'node --test fallito'), false);
  });
}

test('C14: test modificato dopo la ricevuta = rifiuto', () => {
  const ctx = ready('js', 'vitest');
  put(ctx.root, ctx.testFile, `${TEST_SRC}// cambiato dopo\n`);
  const r = verdict(ctx, recorder());
  assert.equal(r.ok, false);
  assert.equal(has(r, ctx.testFile), true);
});

test('C15: cambio di versione di vitest nell impronta = rifiuto che nomina runner, con node nessuna chiave', () => {
  const ctx = ready('js', 'vitest');
  const make = (runner) => qr.fingerprint({ root: ctx.root, source: 'src/a.js', tests: [ctx.testFile], command: 'c', timeoutFactor: 2, toolsDir: makeTools(), runner });
  const before = make('vitest');
  assert.deepEqual(before.runner, { name: 'vitest', version: '1.0.0' });
  installRunner(ctx.root, 'vitest', '2.0.0');
  const after = make('vitest');
  assert.deepEqual(after.runner, { name: 'vitest', version: '2.0.0' });
  assert.equal(qr.diffFingerprint('src/a.js', before, after).some((x) => x.includes('runner')), true);
  assert.equal(qr.samePrintReasons('src/a.js', before, after).some((x) => x.includes('runner')), true);
  assert.deepEqual(qr.samePrintReasons('src/a.js', make('node'), make('node')), []);
  assert.equal('runner' in make('node'), false);
});

test('C16: output .mts con tsconfig e senza typecheck in ricevuta v2 = rifiuto', () => {
  const ctx = ready('mts', 'node');
  put(ctx.root, 'tsconfig.json', '{}');
  const q = JSON.parse(read(ctx.root, `${DIR}/output/quality.json`));
  q.version = 2;
  put(ctx.root, `${DIR}/output/quality.json`, JSON.stringify(q));
  const r = verdict(ctx, recorder());
  assert.equal(r.ok, false);
  assert.equal(r.reasons.includes('typecheck mancante: rigenera la ricevuta'), true);
});

test('C18: check con runner node e test .ts passa per runArgs', () => {
  const ctx = ready('ts', 'node');
  const rec = recorder();
  const r = verdict(ctx, rec);
  assert.equal(has(r, 'fallito'), false, r.reasons.join('|'));
  const runners = require('../.claude/routing/runners.cjs');
  assert.deepEqual(rec.calls[0], runners.runArgs('node', [ctx.testFile], process.versions.node));
});

// ---- M: mutanti sopravvissuti (typecheckShape, commandTests, toolsDir) e fingerprintReasons ----
const HANDOFF = `${DIR}/output/handoff.md`;
function upgradeV2(ctx, mut = {}) {
  const q = JSON.parse(read(ctx.root, `${DIR}/output/quality.json`));
  const logs = `${DIR}/output/logs`;
  put(ctx.root, `${logs}/mutator.log`, 'mutator\n');
  q.version = 2;
  q.host = { cpus: 4, loadavg: [0.1, 0.1, 0.1] };
  const rv = JSON.parse(read(ctx.root, `${DIR}/output/review.json`));
  q.lint = writeLint(ctx.root, DIR, rv.files.map((f) => f.path), { base: rv.baseCommit });
  const m = {
    mode: 'full', fingerprint: null, workers: 2, timeoutFactor: 2, command: q.testCommand,
    sites: 0, killed: 0, survived: 0, uncovered: 0, executed: 0, forms: [], outcomes: {},
    snapshot: { before: 'a', after: 'a' }, log: { path: `${logs}/mutator.log`, sha256: sha(read(ctx.root, `${logs}/mutator.log`)) }, exit: 0,
    timeouts: null, tests: { selected: [ctx.testFile], excluded: [] }, ...mut,
  };
  q.files.find((f) => f.path.startsWith('src/')).mutation = m;
  put(ctx.root, `${logs}/dryer.log`, 'dryer\n');
  put(ctx.root, `${logs}/dry.edn`, '{:candidates []}\n');
  q.tools.dryer = { exit: 0, log: `${logs}/dryer.log`, logSha256: sha(read(ctx.root, `${logs}/dryer.log`)) };
  q.dry = {
    threshold: 0.8, minLines: 4, minNodes: 20, edn: { path: `${logs}/dry.edn`, sha256: sha(read(ctx.root, `${logs}/dry.edn`)) },
    corpus: { count: 3, sha256: sha('corpus') },
    analyzed: ['src/a.js', ctx.testFile].map((file) => ({ file, ext: '.js', canary: true, nodeCheck: 0 })),
    pairs: [], untouched: 0,
  };
  put(ctx.root, `${DIR}/output/quality.json`, JSON.stringify(q));
  put(ctx.root, `${DIR}/output/handoff.md`, `# handoff\nDryer: 0 coppie toccate, 0 motivate, 0 non toccate, log ${q.dry.edn.sha256.slice(0, 12)}\n`);
  return q;
}

test('M: typecheck con un solo campo sbagliato e sempre non valido, senza leggere il log', () => {
  const good = { command: 'tsc', exit: 0, errors: { plan: 0, other: 0 }, log: 'tc.log', logSha256: 'x' };
  const bad = [
    { ...good, command: 5 }, { ...good, exit: '0' }, { ...good, errors: 'x' }, { ...good, errors: null },
    { ...good, errors: { plan: '0', other: 0 } }, { ...good, errors: { plan: 0, other: '0' } },
    { ...good, log: 5 }, { ...good, logSha256: 5 },
  ];
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'qrr-tcm-')));
  TMP_DIRS.push(root);
  for (const tc of bad) {
    const reasons = qr.typecheckReasons(root, { version: 1, typecheck: tc }, ['src/a.mts']);
    assert.equal(reasons.some((x) => x.includes('typecheck non valido: servono command')), true, JSON.stringify(tc));
    assert.equal(reasons.length, 1, JSON.stringify(tc));
  }
});

test('M: ricevuta v2 con testCommand non valido, nessuna eccezione e test dichiarati estranei', () => {
  const ctx = ready('js', 'node', {}, [HANDOFF]);
  const q = upgradeV2(ctx);
  q.testCommand = 5;
  put(ctx.root, `${DIR}/output/quality.json`, JSON.stringify(q));
  const r = verdict(ctx, recorder());
  assert.equal(r.ok, false);
  assert.equal(has(r, 'ricevuta non valida'), false, r.reasons.join('|'));
  assert.equal(has(r, 'testCommand non valido'), true, r.reasons.join('|'));
  assert.equal(has(r, `src/a.js: test estranei al testCommand: ${ctx.testFile}`), true, r.reasons.join('|'));
});

function incrementalCtx(runner = 'vitest') {
  const ctx = ready('js', runner, {}, [HANDOFF]);
  put(ctx.root, '.gitignore', 'node_modules/\n');
  const toolsDir = makeTools();
  const fp = qr.fingerprint({ root: ctx.root, source: 'src/a.js', tests: [ctx.testFile], command: JSON.parse(read(ctx.root, `${DIR}/output/quality.json`)).testCommand, timeoutFactor: 2, toolsDir, runner });
  const q = upgradeV2(ctx, { mode: 'incremental', fingerprint: fp, command: JSON.parse(read(ctx.root, `${DIR}/output/quality.json`)).testCommand });
  return { ...ctx, toolsDir, q };
}
const fpNamed = (r) => r.reasons.some((x) => x.includes('impronta'));

test('M: fingerprintReasons accetta se nulla cambia e rifiuta se cambia la versione del runner', () => {
  const ctx = incrementalCtx();
  const ok = qr.check(ctx.root, DIR, [ctx.testFile], { spawn: recorder().spawn, toolsDir: ctx.toolsDir });
  assert.equal(fpNamed(ok), false, ok.reasons.join('|'));
  assert.deepEqual(ok, { ok: true, reasons: [] });
  installRunner(ctx.root, 'vitest', '2.0.0');
  const r = qr.check(ctx.root, DIR, [ctx.testFile], { spawn: recorder().spawn, toolsDir: ctx.toolsDir });
  assert.equal(r.ok, false);
  assert.equal(has(r, 'src/a.js: impronta ricalcolata diversa (runner)'), true, r.reasons.join('|'));
});

test('M: toolsDir assente usa UB_TOOLS_DIR, quello passato ha la precedenza', () => {
  const ctx = incrementalCtx();
  const other = makeTools();
  put(other, 'mutator/src/mutator/engine.py', 'x = 2\n');
  const saved = process.env.UB_TOOLS_DIR;
  try {
    process.env.UB_TOOLS_DIR = ctx.toolsDir;
    assert.deepEqual(qr.check(ctx.root, DIR, [ctx.testFile], { spawn: recorder().spawn }), { ok: true, reasons: [] });
    process.env.UB_TOOLS_DIR = other;
    assert.deepEqual(qr.check(ctx.root, DIR, [ctx.testFile], { spawn: recorder().spawn, toolsDir: ctx.toolsDir }), { ok: true, reasons: [] });
    const r = qr.check(ctx.root, DIR, [ctx.testFile], { spawn: recorder().spawn });
    assert.equal(has(r, 'impronta ricalcolata diversa (mutator)'), true, r.reasons.join('|'));
  } finally {
    if (saved === undefined) delete process.env.UB_TOOLS_DIR; else process.env.UB_TOOLS_DIR = saved;
  }
});

// ---- planTests: test di ogni runner registrato ----
test('planTests: node, vitest, misto, nessuno e given fuori piano', () => {
  const t = (runner, file) => ({ runner, file, because: 'x' });
  assert.deepEqual(qr.planTests({ tests: [t('node', 'a.cjs'), t('node', 'b.cjs')] }), ['a.cjs', 'b.cjs']);
  assert.deepEqual(qr.planTests({ tests: [t('pytest', 't.py'), t('pytest', 'u.py')] }), ['t.py', 'u.py']);
  assert.throws(() => qr.planTests({ tests: [t('vitest', 'a.test.ts'), t('pytest', 't.py')] }), /runner diversi nello stesso piano: vitest, pytest/);
  assert.throws(() => qr.planTests({ tests: [t('vitest', 'a.ts'), t('node', 'b.cjs'), t('jest', 'c.js')] }), /runner diversi nello stesso piano: vitest, node, jest/);
  assert.throws(() => qr.planTests({ tests: [t('mocha', 't.js')] }), /nessun test con ricevuta di qualità nel piano/);
  assert.throws(() => qr.planTests({}), /nessun test con ricevuta di qualità nel piano/);
  assert.deepEqual(qr.planTests({ tests: [t('node', 'a.cjs'), t('node', 'b.cjs')] }, ['b.cjs']), ['b.cjs']);
  assert.throws(() => qr.planTests({ tests: [t('node', 'a.cjs')] }, ['a.cjs', 'z.cjs']), /tests fuori piano: z\.cjs/);
});
