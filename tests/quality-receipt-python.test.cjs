'use strict';
// Ricevuta di qualita' con test pytest e file .py: TEST_PATTERN, DRY_EXT, versioni, uscite, impronta.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');
const runners = require('../.claude/routing/runners.cjs');
const { put, tmpDir, git, sha256 } = require('./helpers/lint-fixture.cjs');

const DIR = '.icm/r/02';
const LOGS = `${DIR}/output/logs`;
const SRC = 'src/calc.py';
const TEST = 'tests/test_calc.py';
const PYTEST_CMD = `python -m pytest -p no:cacheprovider ${TEST}`;
const PY_INFO = { interpreter: 'python3', version: '3.12.1', pytest: '8.0.0', coverage: '7.4.0' };

let template = null;
// Repository di partenza costruito una volta e copiato per ogni prova.
function baseRepo() {
  const root = tmpDir('qrp-');
  git(root, 'init', '-q');
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '02', contract: `${DIR}/CONTEXT.md`, inputs: [], outputs: [SRC, TEST] }] }));
  put(root, SRC, 'def add(a, b):\n    return a + b\n');
  put(root, TEST, 'from src.calc import add\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  put(root, SRC, 'def add(a, b):\n    return b + a\n');
  put(root, TEST, 'from src.calc import add\n\n\ndef test_add():\n    assert add(1, 2) == 3\n');
  return root;
}

function freshRepo() {
  template = template || baseRepo();
  const root = tmpDir('qrp-');
  fs.cpSync(template, root, { recursive: true });
  return root;
}

const gitOnly = (cmd, args, opts) => spawnSync(cmd, args, opts);

// Spawn finto: registra le chiamate dei test e risponde con `status`; il resto passa a git.
function recorder(status = 0) {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    if (cmd === 'git') return gitOnly(cmd, args, opts);
    calls.push({ cmd, args, opts });
    return { status };
  };
  return { calls, spawn };
}

function receipt(root, testCommand, extra) {
  const tool = (n) => {
    put(root, `${LOGS}/${n}.log`, `${n}\n`);
    return { exit: 0, log: `${LOGS}/${n}.log`, logSha256: sha256(`${n}\n`) };
  };
  put(root, `${LOGS}/lcov.info`, `SF:${SRC}\nend_of_record\n`);
  const fileEntry = (p) => ({ path: p, sha256: qr.sha256Text(fs.readFileSync(path.join(root, p))) });
  const q = {
    version: 1,
    testCommand,
    files: [SRC, TEST].map(fileEntry),
    coverage: { log: `${LOGS}/lcov.info`, sha256: sha256(`SF:${SRC}\nend_of_record\n`) },
    tools: { crapper: tool('crapper'), mutator: tool('mutator') },
    crap: [{ file: SRC, name: 'add', line: 1, endLine: 2, crap: 1 }],
    survivors: [],
    uncovered: [],
    ...extra,
  };
  put(root, `${DIR}/output/quality.json`, JSON.stringify(q));
}

// Repository con review e ricevuta pronti; `extra` aggiunge o sostituisce campi della ricevuta.
function ready(extra = { python: PY_INFO }, command = PYTEST_CMD) {
  const root = freshRepo();
  qr.review(root, DIR, { spawn: recorder().spawn });
  receipt(root, command, extra);
  return root;
}

const verdict = (root, rec, tests = [TEST]) => qr.check(root, DIR, tests, { spawn: rec.spawn });
const has = (r, text) => r.reasons.some((x) => x.includes(text));
const INCOMPLETE = 'ricevuta Python incompleta: mancano le versioni di Python o pytest; rigenera la ricevuta';

test('TEST_PATTERN riconosce conftest.py e non il codice o myconftest.py', () => {
  for (const f of ['conftest.py', 'tests/conftest.py', 'pkg/conftest.py', 'src\\conftest.py']) assert.equal(qr.TEST_PATTERN.test(f), true, f);
  for (const f of ['myconftest.py', 'src/myconftest.py', SRC, 'conftest.pyc']) assert.equal(qr.TEST_PATTERN.test(f), false, f);
});

test('DRY_EXT contiene .py e SUPPORTED lo ammette', () => {
  assert.equal(qr.DRY_EXT.has('.py'), true);
  assert.equal(qr.SUPPORTED.has('.py'), true);
});

test('ricevuta pytest valida: interprete del progetto, argomenti e ambiente del figlio', () => {
  const root = ready();
  const rec = recorder();
  assert.deepEqual(verdict(root, rec), { ok: true, reasons: [] });
  assert.equal(rec.calls.length, 1);
  assert.equal(rec.calls[0].cmd, runners.executable('pytest', root));
  assert.deepEqual(rec.calls[0].args, runners.runArgs('pytest', [TEST], process.versions.node));
  assert.equal(rec.calls[0].opts.env.PYTHONDONTWRITEBYTECODE, '1');
  assert.equal('NODE_TEST_CONTEXT' in rec.calls[0].opts.env, false);
});

test('versioni mancanti con pytest: ricevuta incompleta, senza lanciare altro di diverso', () => {
  const bad = [undefined, null, 'x', {}, { ...PY_INFO, version: '' }, { ...PY_INFO, pytest: 8 }, { interpreter: 'python3', coverage: '1' }];
  for (const python of bad) {
    const r = verdict(ready({ python }), recorder());
    assert.equal(r.ok, false, JSON.stringify(python));
    assert.deepEqual(r.reasons.filter((x) => x.includes('Python')), [INCOMPLETE], JSON.stringify(python));
  }
});

test('pytest uscita 5: nessun test raccolto, con i file separati da virgola e spazio', () => {
  const root = ready(undefined, `${PYTEST_CMD} tests/test_other.py`);
  const r = verdict(root, recorder(5), [TEST, 'tests/test_other.py']);
  assert.equal(has(r, `pytest: nessun test raccolto in ${TEST}, tests/test_other.py (exit 5): controlla nome del file e selettore`), true, r.reasons.join('|'));
  assert.equal(has(r, 'fallito'), false);
});

test('pytest uscita 1: fallito con il nome del runner', () => {
  const r = verdict(ready(), recorder(1));
  assert.equal(has(r, 'pytest fallito (exit 1)'), true, r.reasons.join('|'));
  assert.equal(has(r, 'nessun test raccolto'), false);
});

test('uscita 5 con node resta un fallimento comune', () => {
  const r = qr.check(freshNodeRoot(), DIR, [TEST], { spawn: recorder(5).spawn });
  assert.equal(has(r, 'node --test fallito (exit 5)'), true, r.reasons.join('|'));
  assert.equal(has(r, 'nessun test raccolto'), false);
});

function freshNodeRoot() {
  return ready({}, `node --test ${TEST}`);
}

test('runner node senza chiave python: nessun obbligo, node come eseguibile, ambiente invariato', () => {
  const rec = recorder();
  assert.deepEqual(qr.check(freshNodeRoot(), DIR, [TEST], { spawn: rec.spawn }), { ok: true, reasons: [] });
  assert.equal(rec.calls[0].cmd, process.execPath);
  assert.equal(rec.calls[0].opts.env.PYTHONDONTWRITEBYTECODE, process.env.PYTHONDONTWRITEBYTECODE);
});

function makeTools() {
  const dir = tmpDir('qrp-tools-');
  put(dir, 'mutator/src/mutator/engine.py', 'x = 1\n');
  return dir;
}

function printOf(root, extra = {}) {
  return qr.fingerprint({ root, source: SRC, tests: [TEST], command: 'c', timeoutFactor: 2, toolsDir: makeTools(), runner: 'pytest', ...extra });
}

test('impronta: la chiave python compare solo se passata e le altre restano uguali', () => {
  const root = ready();
  const without = printOf(root);
  const withPy = printOf(root, { python: PY_INFO });
  assert.equal('python' in without, false);
  assert.deepEqual(withPy.python, PY_INFO);
  const { python: _p, ...rest } = withPy;
  assert.deepEqual(rest, without);
  assert.deepEqual(Object.keys(without), ['mutator', 'source', 'command', 'node', 'timeoutFactor', 'tests', 'deps']);
});

test('impronta: cambio della versione di pytest nomina python, assenza uguale non differisce', () => {
  const root = ready();
  const before = printOf(root, { python: PY_INFO });
  const after = printOf(root, { python: { ...PY_INFO, pytest: '9.0.0' } });
  assert.equal(qr.diffFingerprint(SRC, before, after).some((x) => x.includes('(python)')), true);
  assert.equal(qr.samePrintReasons(SRC, before, after).some((x) => x.includes('python')), true);
  assert.deepEqual(qr.diffFingerprint(SRC, printOf(root), printOf(root)), []);
  assert.equal(qr.diffFingerprint(SRC, printOf(root), before).some((x) => x.includes('python')), true);
});

// ---- mutanti: copertura, ambiente del figlio, versioni ----

test('runTests: senza chiedere la copertura, vitest senza provider non lamenta nulla', () => {
  const root = ready({}, 'node node_modules/vitest/vitest.mjs run tests/test_calc.py');
  put(root, 'node_modules/vitest/vitest.mjs', 'x\n');
  const rec = recorder();
  const r = verdict(root, rec);
  assert.equal(has(r, 'copertura'), false, r.reasons.join('|'));
  assert.deepEqual(r, { ok: true, reasons: [] });
  assert.equal(rec.calls.length, 1);
});

test('childEnv: PYTHONDONTWRITEBYTECODE 1 con pytest, assente con node se non nell\'ambiente', () => {
  const saved = process.env.PYTHONDONTWRITEBYTECODE;
  delete process.env.PYTHONDONTWRITEBYTECODE;
  try {
    const py = recorder();
    verdict(ready(), py);
    assert.equal(py.calls[0].opts.env.PYTHONDONTWRITEBYTECODE, '1');
    const nd = recorder();
    verdict(freshNodeRoot(), nd);
    assert.equal('PYTHONDONTWRITEBYTECODE' in nd.calls[0].opts.env, false);
  } finally {
    if (saved !== undefined) process.env.PYTHONDONTWRITEBYTECODE = saved;
  }
});

test('nonEmptyStr: versioni di un carattere valide, stringa vuota no', () => {
  assert.deepEqual(verdict(ready({ python: { ...PY_INFO, version: '3', pytest: '8' } }), recorder()), { ok: true, reasons: [] });
  for (const python of [{ ...PY_INFO, version: '' }, { ...PY_INFO, pytest: '' }]) {
    const r = verdict(ready({ python }), recorder());
    assert.equal(r.ok, false);
    assert.deepEqual(r.reasons.filter((x) => x.includes('Python')), [INCOMPLETE]);
  }
});
