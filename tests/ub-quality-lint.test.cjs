'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../tools/ub-quality/ub-quality.cjs');

const TSC_FILE = 'node_modules/typescript/bin/tsc';
// tsc scrive sempre / anche su Windows, quindi normalizziamo la root.
const tsAbs = (root, rel) => `${root.replace(/\\/g, '/')}/${rel}`;
const isLint = (c) => Boolean(c.args && /lint\.cjs$/.test(c.args[0] || ''));

function put(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function fakeDryer(args) {
  const tmpRoot = args[args.indexOf('--root') + 1];
  fs.mkdirSync(path.join(tmpRoot, '.metrics'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, '.metrics', 'dry.edn'), '{:candidates []}\n');
}

// Progetto minimo; `lint(root)` risponde al finto lint.cjs; ritorna chiamate, righe e ricevuta.
function lintRun({ lint, lcov = true, crapperFails = false, files = ['src/a.ts', 'tests/a.test.ts'] } = {}) {
  const tmp = fs.realpathSync.native(os.tmpdir());
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tmp, 'ub-lint-')));
  const toolsDir = fs.realpathSync.native(fs.mkdtempSync(path.join(tmp, 'ub-lint-tools-')));
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  for (const f of ['src/a.ts', 'tests/a.test.ts', 'src/b.md', 'src/c.js']) put(root, f, 'x\n');
  put(root, TSC_FILE, '');
  put(root, 'tsconfig.json', '{}');
  put(root, 'run.json', JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts, at: lines.length });
    if (isLint({ args })) return lint ? lint(root) : { status: 0, stdout: '' };
    if (args && args[0] === TSC_FILE) return { status: 0, stdout: `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` };
    if (cmd === process.execPath) {
      if (lcov) put(root, 'coverage/lcov.info', `SF:${root}/src/a.ts\nend_of_record\n`);
      return { status: 0 };
    }
    if (crapperFails && path.basename(cmd) === 'crapper') return { status: null, error: new Error('spawn fallito') };
    if (path.basename(cmd) === 'crapper') put(root, '.metrics/crap.edn', '{:entries []}');
    if (path.basename(cmd) === 'dryer') fakeDryer(args);
    return { status: 0, stdout: 'ok\n' };
  };
  const argv = ['--run', '--receipt', 'phase', '--test-command', 'node --test tests/a.test.ts', ...files];
  const status = main(argv, { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s), { spawn, platform: 'linux', root, nodeVersion: '24.0.0' });
  const q = path.join(root, 'phase', 'output', 'quality.json');
  const quality = fs.existsSync(q) ? JSON.parse(fs.readFileSync(q, 'utf8')) : null;
  const logPath = path.join(root, 'phase', 'output', 'logs', 'lint.log');
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : null;
  return { status, lines, calls, lintCalls: calls.filter(isLint), quality, log, root };
}

function strip(r) {
  const q = JSON.parse(JSON.stringify(r.quality));
  q.createdAt = 0;
  q.startedAt = 0;
  q.finishedAt = 0;
  delete q.typecheck.logSha256;
  return JSON.stringify(q).replaceAll(r.root, 'R');
}
const idx = (r, pred) => r.calls.findIndex(pred);

test('A17: il lint gira dopo i tipi e prima della copertura', () => {
  const r = lintRun();
  const tsc = idx(r, (c) => c.args && c.args[0] === TSC_FILE);
  const lint = idx(r, isLint);
  const cov = idx(r, (c, i) => i > lint && c.cmd === process.execPath);
  assert.ok(tsc >= 0 && lint > tsc && cov > lint);
});

test('A17: esito e ricevuta identici con e senza problemi', () => {
  const clean = lintRun({ lint: () => ({ status: 0, stdout: 'Analisi statica: nessun problema nuovo\n' }) });
  const dirty = lintRun({ lint: () => ({ status: 0, stdout: 'src/a.ts:3 no-x nuovo\nAnalisi statica: 1 problema nuovo\n' }) });
  assert.equal(clean.status, 0);
  assert.equal(dirty.status, 0);
  assert.equal(strip(clean), strip(dirty));
  assert.ok(dirty.lines.includes('avviso lint: src/a.ts:3 no-x nuovo'));
  assert.ok(dirty.lines.includes('avviso lint: Analisi statica: 1 problema nuovo'));
});

test('strumento che esce diversa da 0: prima riga di stderr, esito invariato', () => {
  const r = lintRun({ lint: () => ({ status: 3, stdout: '', stderr: 'manca eslint\naltro\n' }) });
  assert.equal(r.status, 0);
  assert.ok(r.lines.includes('lint non eseguito: manca eslint'));
  assert.ok(r.quality);
});

test('errore di spawn e timeout non fermano il giro', () => {
  const thrown = lintRun({ lint: () => { throw new Error('boom'); } });
  assert.equal(thrown.status, 0);
  assert.ok(thrown.lines.includes('lint non eseguito: boom'));
  const slow = lintRun({ lint: () => ({ status: null, error: new Error('spawnSync ETIMEDOUT'), stdout: '' }) });
  assert.equal(slow.status, 0);
  assert.ok(slow.lines.includes('lint non eseguito: spawnSync ETIMEDOUT'));
});

test('lancio: node lint.cjs check con solo file JS/TS, cwd root, timeout 180000', () => {
  const r = lintRun({ files: ['src/a.ts', 'src/b.md', 'src/c.js'] });
  assert.equal(r.lintCalls.length, 1);
  const c = r.lintCalls[0];
  assert.equal(c.cmd, process.execPath);
  assert.ok(c.args[0].endsWith(path.join('static-analysis', 'lint.cjs')));
  assert.deepEqual(c.args.slice(1), ['check', 'tests/a.test.ts', 'src/a.ts', 'src/c.js']);
  assert.equal(c.opts.cwd, r.root);
  assert.equal(c.opts.timeout, 180000);
  assert.equal(c.opts.maxBuffer, 268435456);
});

test('il log lint.log contiene gli avvisi', () => {
  const r = lintRun({ lint: () => ({ status: 0, stdout: 'src/a.ts:3 no-x nuovo\n' }) });
  assert.match(r.log, /avviso lint: src\/a\.ts:3 no-x nuovo/);
});

test('nessun file JS/TS: non si lancia nulla e non c\'e log', () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'ub-lint-')));
  const { lintStep } = require('../tools/ub-quality/ub-quality.cjs');
  const calls = [];
  lintStep({ spawn: (...a) => calls.push(a), out: (s) => calls.push(s), exists: () => true }, { root, receipt: 'phase', files: ['README.md'] }, ['notes.txt']);
  assert.deepEqual(calls, []);
});

test('lint.cjs assente: lo dice e non lancia il lint', () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'ub-lint-')));
  fs.mkdirSync(path.join(root, 'phase', 'output', 'logs'), { recursive: true });
  const { lintStep } = require('../tools/ub-quality/ub-quality.cjs');
  const calls = [];
  const lines = [];
  lintStep({ spawn: (...a) => calls.push(a), out: (s) => lines.push(s), exists: () => false }, { root, receipt: 'phase', files: [] }, ['a.ts']);
  assert.deepEqual(calls, []);
  assert.deepEqual(lines, ['lint non disponibile in questo progetto']);
});

test('lint.log: stdout seguito da stderr, ciascuno anche assente', () => {
  const both = lintRun({ lint: () => ({ status: 0, stdout: 'out\n', stderr: 'err\n' }) });
  assert.equal(both.log, 'avviso lint: out\nout\nerr\n');
  const onlyOut = lintRun({ lint: () => ({ status: 0, stdout: 'out\n', stderr: undefined }) });
  assert.equal(onlyOut.log, 'avviso lint: out\nout\n');
  const onlyErr = lintRun({ lint: () => ({ status: 0, stdout: undefined, stderr: 'err\n' }) });
  assert.equal(onlyErr.log, '\nerr\n');
});

test('copertura non generata: uscita 1, messaggio, nessuna ricevuta', () => {
  const r = lintRun({ lcov: false });
  assert.equal(r.status, 1);
  assert.ok(r.lines.includes('copertura lcov non generata: test falliti o lcov assente'));
  assert.equal(r.quality, null);
});

test('dryer lanciato come dryer: ricevuta con dry e --root temporanea', () => {
  const r = lintRun();
  assert.equal(r.status, 0);
  assert.ok(r.quality.dry);
  const d = r.calls.filter((c) => path.basename(c.cmd) === 'dryer');
  assert.equal(d.length, 1);
  const dryRoot = d[0].args[d[0].args.indexOf('--root') + 1];
  assert.ok(path.isAbsolute(dryRoot));
  assert.notEqual(dryRoot, r.root);
});

test('strumento che non parte: uscita 1 e nessuna ricevuta', () => {
  const r = lintRun({ crapperFails: true });
  assert.equal(r.status, 1);
  assert.equal(r.quality, null);
});
