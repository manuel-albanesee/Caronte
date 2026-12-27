'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { main, lintStep } = require('../tools/ub-quality/ub-quality.cjs');
const { checkOutput, sha256, put, tmpDir, git } = require('./helpers/lint-fixture.cjs');
const { lintReasons } = require('../.claude/routing/lint-receipt.cjs');

const TSC_FILE = 'node_modules/typescript/bin/tsc';
// tsc scrive sempre / anche su Windows, quindi normalizziamo la root.
const tsAbs = (root, rel) => `${root.replace(/\\/g, '/')}/${rel}`;
const BASE = 'a'.repeat(40);
const INSTALL = 'node tools/static-analysis/lint-tools.cjs install';
const isLint = (c) => Boolean(c.args && /lint\.cjs$/.test(c.args[0] || ''));
const isTsc = (c) => Boolean(c.args && c.args[0] === TSC_FILE);

function fakeDryer(args) {
  const tmpRoot = args[args.indexOf('--root') + 1];
  fs.mkdirSync(path.join(tmpRoot, '.metrics'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, '.metrics', 'dry.edn'), '{:candidates []}\n');
}

function reviewText(review, base) {
  if (review === null) return null;
  if (review === undefined) return JSON.stringify({ baseCommit: base });
  return typeof review === 'string' ? review : JSON.stringify(review);
}

function readIfFile(p) {
  return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8') : null;
}

// Progetto minimo; `lint(root, base, files)` risponde al finto lint.cjs (di default: nessun problema).
// `review`: undefined = review.json con `base`, null = assente, stringa = testo grezzo, oggetto = JSON.
function lintRun({ lint, lcov = true, crapperFails = false, base = BASE, review, files = ['src/a.ts', 'tests/a.test.ts'] } = {}) {
  const root = tmpDir('ub-lint-');
  const toolsDir = tmpDir('ub-lint-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  for (const f of ['src/a.ts', 'tests/a.test.ts', 'src/b.md', 'src/c.js']) put(root, f, 'x\n');
  put(root, TSC_FILE, '');
  put(root, 'tsconfig.json', '{}');
  put(root, 'run.json', JSON.stringify({ stages: [{ id: '02', contract: 'phase/CONTEXT.md', inputs: [], outputs: [] }] }));
  const text = reviewText(review, base);
  if (text !== null) put(root, 'phase/output/review.json', text);
  const calls = [];
  const lines = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts, at: lines.length });
    if (isLint({ args })) {
      const list = args.slice(args.indexOf('--json') + 1);
      if (lint) return lint(root, args[args.indexOf('--base') + 1], list);
      return { status: 0, stdout: checkOutput(root, base, list) };
    }
    if (isTsc({ args })) return { status: 0, stdout: `${tsAbs(root, 'src/a.ts')}\n${tsAbs(root, 'tests/a.test.ts')}\n` };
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
  const quality = readIfFile(path.join(root, 'phase', 'output', 'quality.json'));
  const failed = readIfFile(path.join(root, 'phase', 'output', 'lint-failed.json'));
  return {
    status,
    lines,
    calls,
    lintCalls: calls.filter(isLint),
    quality: quality === null ? null : JSON.parse(quality),
    failed: failed === null ? null : JSON.parse(failed),
    log: readIfFile(path.join(root, 'phase', 'output', 'logs', 'lint.log')),
    root,
  };
}

const lintLines = (r) => r.lines.filter((l) => l.startsWith('lint'));
const after = (r, i) => r.calls.slice(i + 1);

function assertLintStopped(r, line) {
  assert.equal(r.status, 1);
  assert.deepEqual(lintLines(r), [line]);
  assert.equal(r.quality, null);
}

test('ordine: tipi, poi lint, poi copertura', () => {
  const r = lintRun();
  const tsc = r.calls.findIndex(isTsc);
  const lint = r.calls.findIndex(isLint);
  const cov = r.calls.findIndex((c, i) => i > lint && c.cmd === process.execPath);
  assert.equal(r.status, 0);
  assert.ok(tsc >= 0);
  assert.ok(lint > tsc);
  assert.ok(cov > lint);
});

test('ricevuta: chiave lint completa con log, hash e comando esatti', () => {
  const stdout = checkOutput(tmpDir('ub-lint-'), BASE, ['tests/a.test.ts', 'src/a.ts']);
  const r = lintRun({ lint: () => ({ status: 0, stdout }), files: ['src/a.ts'] });
  const { version, texts, ...fields } = JSON.parse(stdout);
  assert.equal(r.status, 0);
  assert.deepEqual(r.quality.lint, {
    ...fields,
    command: `node tools/static-analysis/lint.cjs check --base ${BASE} --json tests/a.test.ts src/a.ts`,
    exit: 0,
    log: 'phase/output/logs/lint.log',
    logSha256: sha256(stdout),
  });
  assert.equal(r.log, stdout);
  assert.deepEqual(lintLines(r), ['lint: 0 nuovi, 0 vecchi, 0 corretti, 0 eccezioni']);
});

test('lancio: check --base <sha> --json con soli file JS/TS, cwd root, timeout 180000', () => {
  const r = lintRun({ files: ['src/a.ts', 'src/b.md', 'src/c.js'] });
  assert.equal(r.lintCalls.length, 1);
  const c = r.lintCalls[0];
  assert.equal(c.cmd, process.execPath);
  assert.ok(c.args[0].endsWith(path.join('static-analysis', 'lint.cjs')));
  assert.deepEqual(c.args.slice(1), ['check', '--base', BASE, '--json', 'tests/a.test.ts', 'src/a.ts', 'src/c.js']);
  assert.equal(c.opts.cwd, r.root);
  assert.equal(c.opts.timeout, 180000);
  assert.equal(c.opts.maxBuffer, 268435456);
});

test('lancio: file di test ripetuto nel comando e tra i file compare una sola volta', () => {
  const r = lintRun({ files: ['tests/a.test.ts', 'src/a.ts', 'tests/a.test.ts'] });
  assert.equal(r.lintCalls.length, 1);
  assert.deepEqual(r.lintCalls[0].args.slice(1), ['check', '--base', BASE, '--json', 'tests/a.test.ts', 'src/a.ts']);
});

test('problemi nuovi: uscita 1, righe esatte, lint-failed.json, niente ricevuta ne copertura', () => {
  const found = [
    { id: 'i1', path: 'src/a.ts', rule: 'r1', line: 3 },
    { id: 'i2', path: 'src/a.ts', rule: 'r1', line: 9 },
    { id: 'i3', path: 'src/c.js', rule: 'fatal', message: 'parse error' },
  ];
  let stdout = '';
  const lint = (root, base, list) => {
    stdout = checkOutput(root, base, list, { new: found });
    return { status: 0, stdout };
  };
  const r = lintRun({ lint, files: ['src/a.ts', 'src/c.js'] });
  assert.equal(r.status, 1);
  assert.deepEqual(lintLines(r), [
    'lint: nuovo r1 in src/a.ts:3 (i1)',
    'lint: nuovo r1 in src/a.ts:9 (i2)',
    'lint non eseguito su src/c.js: parse error',
    'lint: 3 nuovi, 0 vecchi, 0 corretti, 0 eccezioni',
  ]);
  assert.deepEqual(r.failed, { version: 1, keys: ['lint:src/a.ts:r1', 'lint:src/c.js:fatal'], logSha256: sha256(stdout) });
  assert.equal(r.quality, null);
  assert.equal(after(r, r.calls.findIndex(isLint)).length, 0);
});

test('giro buono: riepilogo con vecchi, corretti ed eccezioni, e cancella un lint-failed.json vecchio', () => {
  const item = (id) => ({ id, path: 'src/a.ts', rule: 'r1', line: 1 });
  const lint = (root, base, list) => {
    put(root, 'phase/output/lint-failed.json', '{"version":1,"keys":[],"logSha256":"x"}');
    return { status: 0, stdout: checkOutput(root, base, list, { old: [item('o1'), item('o2')], fixed: [item('f1')], excepted: [item('e1'), item('e2'), item('e3')] }) };
  };
  const r = lintRun({ lint });
  assert.equal(r.status, 0);
  assert.deepEqual(lintLines(r), ['lint: 0 nuovi, 2 vecchi, 1 corretti, 3 eccezioni']);
  assert.equal(r.failed, null);
  assert.equal(r.quality.lint.old.length, 2);
  assert.equal(r.quality.lint.fixed.length, 1);
  assert.equal(r.quality.lint.excepted.length, 3);
});

test('review.json assente, senza baseCommit, con hash corto o rotto: si ferma senza lanciare il lint', () => {
  const msg = 'lint non eseguito: review.json assente o senza baseCommit; esegui prima la revisione';
  const bad = [null, {}, { baseCommit: 'a'.repeat(39) }, '{rotto'];
  for (const review of bad) {
    const r = lintRun({ review });
    assertLintStopped(r, msg);
    assert.equal(r.lintCalls.length, 0);
  }
});

test('review.json con hash di 64 caratteri: valido e passato al lint', () => {
  const base = 'b'.repeat(64);
  const r = lintRun({ base });
  assert.equal(r.status, 0);
  assert.equal(r.lintCalls[0].args[r.lintCalls[0].args.indexOf('--base') + 1], base);
  assert.equal(r.quality.lint.base, base);
});

test('uscita 3: messaggio con il comando di installazione', () => {
  const r = lintRun({ lint: () => ({ status: 3, stdout: '', stderr: 'ignorato\n' }) });
  assertLintStopped(r, `lint non eseguito: strumento mancante; esegui ${INSTALL}`);
});

test('uscita 1: prima riga non vuota di stderr, oppure uscita, oppure segnale', () => {
  const multi = lintRun({ lint: () => ({ status: 1, stdout: '', stderr: '\n  \nprima\nseconda\n' }) });
  assertLintStopped(multi, 'lint non eseguito: prima');
  const bare = lintRun({ lint: () => ({ status: 1, stdout: '' }) });
  assertLintStopped(bare, 'lint non eseguito: uscita 1');
  const sig = lintRun({ lint: () => ({ status: null, signal: 'SIGTERM', stdout: '' }) });
  assertLintStopped(sig, 'lint non eseguito: terminato da SIGTERM');
});

test('spawn che lancia, con error (timeout) o che ritorna undefined: stop con messaggio', () => {
  assertLintStopped(lintRun({ lint: () => { throw new Error('boom'); } }), 'lint non eseguito: boom');
  assertLintStopped(lintRun({ lint: () => ({ status: null, error: new Error('spawnSync ETIMEDOUT'), stdout: '' }) }), 'lint non eseguito: spawnSync ETIMEDOUT');
  assertLintStopped(lintRun({ lint: () => undefined }), 'lint non eseguito: uscita undefined');
});

test('risposta non valida: JSON rotto o elenco mancante', () => {
  const msg = 'lint non eseguito: risposta non valida';
  assertLintStopped(lintRun({ lint: () => ({ status: 0, stdout: 'non json' }) }), msg);
  for (const key of ['files', 'new', 'old', 'fixed', 'excepted']) {
    const lint = (root, base, list) => {
      const json = JSON.parse(checkOutput(root, base, list));
      delete json[key];
      return { status: 0, stdout: JSON.stringify(json) };
    };
    assertLintStopped(lintRun({ lint }), msg);
  }
});

test('lint.cjs assente: messaggio esatto, nessun lancio', () => {
  const root = tmpDir('ub-lint-');
  const calls = [];
  const lines = [];
  const ctx = { spawn: (...a) => calls.push(a), out: (s) => lines.push(s), exists: () => false };
  const res = lintStep(ctx, { root, receipt: 'phase', files: [] }, ['a.ts']);
  assert.deepEqual(calls, []);
  assert.deepEqual(lines, ['lint non eseguito: tools/static-analysis assente; aggiorna il kit Caronte']);
  assert.deepEqual(res, { code: 1, entry: null });
});

test('nessun file JS/TS: skipped e nessuno spawn', () => {
  const root = tmpDir('ub-lint-');
  const calls = [];
  const res = lintStep({ spawn: (...a) => calls.push(a), out: (s) => calls.push(s), exists: () => true }, { root, receipt: 'phase', files: ['README.md'] }, ['notes.txt']);
  assert.deepEqual(calls, []);
  assert.deepEqual(res, { code: 0, entry: { skipped: 'nessun file JS/TS' } });
});

test('log non scrivibile (cartella al posto di lint.log): uscita 1', () => {
  const lint = (root, base, list) => {
    fs.mkdirSync(path.join(root, 'phase', 'output', 'logs', 'lint.log'), { recursive: true });
    return { status: 0, stdout: checkOutput(root, base, list) };
  };
  const r = lintRun({ lint });
  assert.equal(r.status, 1);
  assert.equal(lintLines(r).length, 1);
  assert.match(lintLines(r)[0], /^lint non eseguito: /);
  assert.equal(r.quality, null);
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

function checkWith(toolsPresent, lintTools) {
  const toolsDir = tmpDir('ub-lint-tools-');
  if (toolsPresent) for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  const saved = process.env.CARONTE_LINT_TOOLS;
  process.env.CARONTE_LINT_TOOLS = lintTools;
  const lines = [];
  try {
    const code = main(['--check'], { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s));
    return { code, lines };
  } finally {
    if (saved === undefined) delete process.env.CARONTE_LINT_TOOLS;
    else process.env.CARONTE_LINT_TOOLS = saved;
  }
}

test('--check: riga sull analisi statica solo se manca, uscita dipende dai tre strumenti', () => {
  const empty = tmpDir('ub-lint-empty-');
  const missingLine = `Analisi statica mancante: esegui ${INSTALL}`;
  const ok = checkWith(true, empty);
  assert.equal(ok.code, 0);
  assert.ok(ok.lines.includes(missingLine));
  const ko = checkWith(false, empty);
  assert.equal(ko.code, 1);
  assert.ok(ko.lines.includes(missingLine));
  assert.ok(ko.lines.some((l) => l.startsWith('Tool mancanti in ')));
});

test('--check: senza CARONTE_LINT_TOOLS vuoto la riga compare solo se il check reale fallisce', () => {
  const real = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'static-analysis', 'lint-tools.cjs'), 'check'], { encoding: 'utf8' });
  const toolsDir = tmpDir('ub-lint-tools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.mkdirSync(path.join(toolsDir, t));
  const lines = [];
  const code = main(['--check'], { UB_TOOLS_DIR: toolsDir }, (s) => lines.push(s));
  assert.equal(code, 0);
  assert.equal(lines.some((l) => l.startsWith('Analisi statica ')), real.status !== 0);
});

// ---- caso 32: prova completa con ESLint vero ----

const GOOD = "'use strict';\nfunction pick(a, b) {\n  if (a) return 1;\n  return b;\n}\nmodule.exports = { pick };\n";
const BAD = "'use strict';\nfunction pick(a, b) {\n  if (a) return 1;\n  return a ? 1 : b ? 2 : 3;\n}\nmodule.exports = { pick };\n";

const readOpt = (p) => (fs.existsSync(p) ? fs.readFileSync(p) : null);

test('prova completa con ESLint vero: problema nuovo, correzione, file cambiato dopo l analisi', (t) => {
  const tools = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'static-analysis', 'lint-tools.cjs'), 'check'], { encoding: 'utf8' });
  if (tools.status !== 0) {
    t.skip('eslint non installato');
    return;
  }
  const root = tmpDir('ub-lint-real-');
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  put(root, 'src/a.cjs', GOOD);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD');
  put(root, 'phase/output/review.json', JSON.stringify({ baseCommit: base }));
  const lines = [];
  const ctx = { spawn: spawnSync, out: (s) => lines.push(s) };
  const o = { root, receipt: 'phase', files: ['src/a.cjs'] };

  put(root, 'src/a.cjs', BAD);
  const bad = lintStep(ctx, o, []);
  assert.equal(bad.code, 1);
  assert.equal(bad.entry, null);
  assert.match(lines[0], new RegExp(`^lint: nuovo sonarjs/no-nested-conditional in src/a\\.cjs:4 \\(.+\\)$`));

  put(root, 'src/a.cjs', GOOD);
  const good = lintStep(ctx, o, []);
  assert.equal(good.code, 0);
  assert.deepEqual(good.entry.new, []);
  assert.equal(good.entry.base, base);
  assert.deepEqual(good.entry.files, ['src/a.cjs']);

  const logRel = good.entry.log;
  const deps = {
    readOpt,
    logReason: (label, buf, expected) => (buf !== null && sha256(buf) === expected ? [] : [`${label}: log non valido`]),
    expected: { tool: good.entry.tool, rulesSha256: good.entry.rulesSha256, since: '2000-01-01' },
  };
  const rctx = { root, quality: { version: 2, lint: good.entry }, review: { baseCommit: base, reviewedAt: '2000-01-01', lintRequired: true }, outputs: ['src/a.cjs'], readOpt };
  assert.ok(fs.existsSync(path.join(root, logRel)));
  assert.deepEqual(lintReasons(rctx, deps), []);

  put(root, 'src/a.cjs', BAD);
  assert.deepEqual(lintReasons(rctx, deps), ["lint: src/a.cjs cambiato dopo l'analisi: rigenera la ricevuta"]);
});
