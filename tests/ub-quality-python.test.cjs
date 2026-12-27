'use strict';
// Python in ub-quality: scelta dei test, dryer (copie e canarino), corpus e passo lint Ruff.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { probeFailure, selectTests, makeCopies, corpusFiles, canaryRead, copyName, lintStep, lintPhase, LINT_STEPS } = require('../tools/ub-quality/ub-quality.cjs');
const { put, tmpDir, git, sha256 } = require('./helpers/lint-fixture.cjs');

const BASE = 'a'.repeat(40);
const TS_CANARY = '__caronte_canary__.ts';
const PY_CANARY = '__caronte_canary__.py';
const RUFF_INSTALL = 'node tools/static-analysis/lint-tools.cjs install ruff';
const ESLINT_INSTALL = 'node tools/static-analysis/lint-tools.cjs install';

// ---- scelta dei test ----

test('pytest: selectTests tiene tutti i test, node li filtra', () => {
  const root = tmpDir('ub-py-');
  put(root, 'src/a.cjs', 'module.exports = 1;\n');
  put(root, 'tests/a.test.cjs', "require('../src/a.cjs');\n");
  put(root, 'tests/b.test.cjs', 'x\n');
  const tests = ['tests/a.test.cjs', 'tests/b.test.cjs'];
  const node = selectTests(root, 'src/a.cjs', tests, { runner: 'node' });
  assert.deepEqual(node.selected, ['tests/a.test.cjs']);
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'pytest' }), { selected: tests, excluded: [] });
  const py = ['tests/test_m.py', 'tests/test_n.py'];
  assert.deepEqual(selectTests(root, 'src/m.py', py, { runner: 'pytest' }), { selected: py, excluded: [] });
});

// ---- dryer: copie e canarino ----

const corpusOf = (root, files) => {
  files.forEach(([rel, text]) => put(root, rel, text));
  return files.map(([rel]) => rel);
};

test('copie: .py senza suffisso, canarino Python dopo una riga vuota sul soggetto', () => {
  const root = tmpDir('ub-py-');
  const tmp = tmpDir('ub-py-tmp-');
  const corpus = corpusOf(root, [['pkg/m.py', 'x = 1\n'], ['src/a.cjs', 'y\n']]);
  const names = makeCopies(tmp, root, corpus, ['pkg/m.py']);
  assert.equal(copyName('pkg/m.py'), 'pkg/m.py');
  assert.deepEqual(names, ['pkg/m.py', 'src/a.cjs.ts', TS_CANARY, PY_CANARY]);
  const subject = fs.readFileSync(path.join(tmp, 'pkg', 'm.py'), 'utf8');
  assert.ok(subject.startsWith('x = 1\n\ndef __caronte_dry_canary__(items, limit):\n'));
  assert.equal(fs.readFileSync(path.join(tmp, 'src', 'a.cjs.ts'), 'utf8'), 'y\n');
});

test('canarino Python: def, ciclo, if, append di un dizionario, return, almeno 4 righe', () => {
  const root = tmpDir('ub-py-');
  const tmp = tmpDir('ub-py-tmp-');
  makeCopies(tmp, root, corpusOf(root, [['m.py', 'x = 1\n']]), []);
  const src = fs.readFileSync(path.join(tmp, PY_CANARY), 'utf8');
  for (const word of ['def ', 'for ', 'if ', '.append({', 'return ']) assert.ok(src.includes(word), word);
  assert.ok(src.trim().split('\n').length >= 4);
});

test('copie: soggetto senza newline finale riceve il canarino della propria famiglia', () => {
  const root = tmpDir('ub-py-');
  const tmp = tmpDir('ub-py-tmp-');
  const corpus = corpusOf(root, [['m.py', 'x = 1'], ['a.ts', 'let a = 1;']]);
  makeCopies(tmp, root, corpus, ['m.py', 'a.ts']);
  assert.ok(fs.readFileSync(path.join(tmp, 'm.py'), 'utf8').startsWith('x = 1\n\ndef __caronte_dry_canary__'));
  const ts = fs.readFileSync(path.join(tmp, 'a.ts'), 'utf8');
  assert.ok(ts.startsWith('let a = 1;\nfunction __caronteDryCanary__'));
  assert.equal(ts.includes('def '), false);
});

test('progetto solo JS: nessun canarino Python', () => {
  const root = tmpDir('ub-py-');
  const tmp = tmpDir('ub-py-tmp-');
  const names = makeCopies(tmp, root, corpusOf(root, [['src/a.cjs', 'y\n']]), ['src/a.cjs']);
  assert.deepEqual(names, ['src/a.cjs.ts', TS_CANARY]);
  assert.equal(fs.existsSync(path.join(tmp, PY_CANARY)), false);
});

test('progetto solo Python: nessun canarino TS', () => {
  const root = tmpDir('ub-py-');
  const tmp = tmpDir('ub-py-tmp-');
  const names = makeCopies(tmp, root, corpusOf(root, [['m.py', 'x = 1\n']]), []);
  assert.deepEqual(names, ['m.py', PY_CANARY]);
  assert.equal(fs.existsSync(path.join(tmp, TS_CANARY)), false);
});

// ---- canaryRead: stessa famiglia ----

const side = (file, start) => ({ file, start, end: start + 8 });
const cand = (a, b, score = 1) => ({ score, left: a, right: b });

test('canaryRead: accetta la coppia solo con canarino e soggetto della stessa famiglia', () => {
  const lines = new Map([['m.py', 2], ['a.cjs', 2]]);
  assert.deepEqual([...canaryRead([cand(side('m.py', 3), side(PY_CANARY, 1))], lines)], ['m.py']);
  assert.deepEqual([...canaryRead([cand(side(PY_CANARY, 1), side('m.py', 3))], lines)], ['m.py']);
  assert.deepEqual([...canaryRead([cand(side('m.py', 3), side(TS_CANARY, 1))], lines)], []);
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 3), side(PY_CANARY, 1))], lines)], []);
  assert.deepEqual([...canaryRead([cand(side('a.cjs', 3), side(TS_CANARY, 1))], lines)], ['a.cjs']);
});

// ---- corpus ----

test('corpus: include i .py del progetto ed esclude venv, .venv, __pycache__, site-packages', () => {
  const root = tmpDir('ub-py-');
  git(root, 'init', '-q');
  const keep = ['pkg/m.py', 'pkg/sub/n.py'];
  const skip = ['.venv/lib/x.py', 'venv/lib/y.py', 'pkg/.venv/z.py', 'pkg/__pycache__/m.py', 'lib/site-packages/q/q.py'];
  corpusOf(root, [...keep, ...skip].map((rel) => [rel, 'x = 1\n']));
  git(root, 'add', '-A');
  assert.deepEqual(corpusFiles(root, spawnSync, []).sort(), keep);
});

// ---- passo lint Ruff ----

const ruffJson = (files, over = {}) => JSON.stringify({ version: 1, analyzer: 'ruff', tool: 'ruff@0', rulesSha256: 'r', base: BASE, files, texts: {}, new: [], old: [], fixed: [], excepted: [], ...over });
const eslintJson = (files, over = {}) => ruffJson(files, { analyzer: 'eslint', tool: 'eslint@0', ...over });
const isPy = (f) => f.endsWith('.py');

function lintEnv({ respond, review = { baseCommit: BASE }, files = ['src/m.py', 'src/a.ts'] } = {}) {
  const root = tmpDir('ub-py-lint-');
  if (review) put(root, 'phase/output/review.json', JSON.stringify(review));
  const calls = [];
  const lines = [];
  const spawn = (cmd, args) => {
    const list = args.slice(args.indexOf('--json') + 1);
    calls.push(list);
    return respond(list);
  };
  const ctx = { spawn, out: (s) => lines.push(s), exists: () => true };
  const read = (rel) => (fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), 'utf8') : null);
  return { root, ctx, calls, lines, o: { root, receipt: 'phase', files }, read };
}

const RUFF = LINT_STEPS[1];
const ok = (list) => ({ status: 0, stdout: (list.some(isPy) ? ruffJson : eslintJson)(list) });

test('tabella dei passi: ESLint predefinito e Ruff', () => {
  assert.deepEqual(LINT_STEPS.map((s) => s.key), ['lint', 'lintPython', 'lintJava']);
  assert.equal(RUFF.install, RUFF_INSTALL);
  assert.equal(LINT_STEPS[0].install, ESLINT_INSTALL);
});

test('Ruff ok: voce con log lint-python.log, solo file .py, nessun lint-failed', () => {
  const env = lintEnv({ respond: ok });
  const res = lintStep(env.ctx, env.o, ['tests/test_m.py'], RUFF);
  assert.equal(res.code, 0);
  assert.deepEqual(env.calls, [['tests/test_m.py', 'src/m.py']]);
  assert.equal(res.entry.analyzer, 'ruff');
  assert.equal(res.entry.log, 'phase/output/logs/lint-python.log');
  assert.equal(res.entry.logSha256, sha256(env.read('phase/output/logs/lint-python.log')));
  assert.deepEqual(env.lines, ['lintPython: 0 nuovi, 0 vecchi, 0 corretti, 0 eccezioni']);
});

test('Ruff problema nuovo: riga con etichetta, chiave lint:<percorso>:<regola>', () => {
  const found = [{ id: 'p1', path: 'src/m.py', rule: 'F401', line: 2 }];
  const env = lintEnv({ respond: (list) => ({ status: 0, stdout: ruffJson(list, { new: found }) }) });
  const res = lintStep(env.ctx, env.o, [], RUFF);
  assert.equal(res.code, 1);
  assert.equal(res.entry, null);
  assert.deepEqual(res.failed.keys, ['lint:src/m.py:F401']);
  assert.deepEqual(env.lines, ['lintPython: nuovo F401 in src/m.py:2 (p1)', 'lintPython: 1 nuovi, 0 vecchi, 0 corretti, 0 eccezioni']);
});

test('Ruff mancante: uscita 3 con il comando di installazione di ruff', () => {
  const env = lintEnv({ respond: () => ({ status: 3, stdout: '' }) });
  assert.deepEqual(lintStep(env.ctx, env.o, [], RUFF), { code: 1, entry: null });
  assert.deepEqual(env.lines, [`lintPython non eseguito: strumento mancante; esegui ${RUFF_INSTALL}`]);
});

test('Ruff senza file .py: saltato e nessuno spawn; ESLint resta il predefinito', () => {
  const env = lintEnv({ respond: ok, files: ['src/a.ts'] });
  assert.deepEqual(lintStep(env.ctx, env.o, ['tests/a.test.ts'], RUFF), { code: 0, entry: { skipped: 'nessun file Python' } });
  assert.deepEqual(env.calls, []);
  assert.deepEqual(lintStep(env.ctx, { ...env.o, files: ['README.md'] }, []), { code: 0, entry: { skipped: 'nessun file JS/TS' } });
});

test('lintPhase: senza .py lintPython manca dalla ricevuta', () => {
  const env = lintEnv({ respond: ok, files: ['src/a.ts'] });
  assert.equal(lintPhase(env.ctx, env.o, []), 0);
  assert.equal(env.ctx.lint.analyzer, 'eslint');
  assert.equal('lintPython' in env.ctx, false);
});

test('lintPhase: entrambi i passi ok, due voci', () => {
  const env = lintEnv({ respond: ok });
  assert.equal(lintPhase(env.ctx, env.o, []), 0);
  assert.equal(env.ctx.lint.analyzer, 'eslint');
  assert.equal(env.ctx.lintPython.analyzer, 'ruff');
  assert.equal(env.calls.length, 2);
});

test('lintPhase: entrambi falliti, un solo lint-failed.json con le chiavi unite e il log del primo', () => {
  const newOf = (p, rule) => [{ id: `i-${rule}`, path: p, rule, line: 1 }];
  const outs = {};
  const respond = (list) => {
    const py = list.some(isPy);
    outs[py ? 'py' : 'js'] = (py ? ruffJson : eslintJson)(list, { new: py ? newOf('src/m.py', 'F401') : newOf('src/a.ts', 'r1') });
    return { status: 0, stdout: outs[py ? 'py' : 'js'] };
  };
  const env = lintEnv({ respond });
  assert.equal(lintPhase(env.ctx, env.o, []), 1);
  assert.equal(env.calls.length, 2);
  assert.deepEqual(JSON.parse(env.read('phase/output/lint-failed.json')), { version: 1, keys: ['lint:src/a.ts:r1', 'lint:src/m.py:F401'], logSha256: sha256(outs.js) });
  assert.equal(env.lines.filter((l) => l.startsWith('lintPython: nuovo')).length, 1);
});

test('lintPhase: fallisce solo Ruff, e un giro pulito cancella lint-failed.json', () => {
  const found = [{ id: 'p1', path: 'src/m.py', rule: 'F401', line: 2 }];
  const bad = lintEnv({ respond: (list) => (list.some(isPy) ? { status: 0, stdout: ruffJson(list, { new: found }) } : ok(list)) });
  assert.equal(lintPhase(bad.ctx, bad.o, []), 1);
  assert.deepEqual(JSON.parse(bad.read('phase/output/lint-failed.json')).keys, ['lint:src/m.py:F401']);
  const good = lintEnv({ respond: ok });
  put(good.root, 'phase/output/lint-failed.json', '{"version":1,"keys":[],"logSha256":"x"}');
  assert.equal(lintPhase(good.ctx, good.o, []), 0);
  assert.equal(good.read('phase/output/lint-failed.json'), null);
});

const TB = [
  'Traceback (most recent call last):',
  '  File "<string>", line 1, in <module>',
  '    import sys,pytest,coverage;print(sys.version.split()[0],pytest.__version__,coverage.__version__)',
  '    ^^^^^^^^^^^^^^^^^^^^^^^^^^',
].join('\n');

test('probeFailure: riconosce il modulo mancante dal motivo, non dalla riga del programma', () => {
  const fail = (reason) => probeFailure('py', { status: 1, stderr: `${TB}\n${reason}\n` });
  assert.equal(fail("ModuleNotFoundError: No module named 'coverage'"), 'copertura Python non disponibile: manca il modulo coverage nell\'interprete py; installalo nel progetto (Caronte non installa dipendenze)');
  assert.equal(fail("ModuleNotFoundError: No module named 'pytest'"), "pytest non trovato nell'interprete py: installalo nel progetto (Caronte non installa dipendenze)");
  assert.match(fail('ModuleNotFoundError: No module named pytest.config'), /^pytest non trovato/);
  assert.match(fail("ModuleNotFoundError: No module named 'coverage.x'"), /^copertura Python/);
  assert.equal(fail("ModuleNotFoundError: No module named 'altro'"), "ModuleNotFoundError: No module named 'altro'");
  assert.equal(probeFailure('py', { error: new Error('x') }), 'interprete Python non trovato: crea .venv o rendi disponibile python3');
  assert.equal(probeFailure('py', { status: 3, stderr: '' }), 'py: uscita 3');
});

// ---- mutanti: interprete, copertura Python, prerequisiti ----

const uq = require('../tools/ub-quality/ub-quality.cjs');
const MUT_PY = { interpreter: '/venv/bin/py', version: '3.12.1', pytest: '8.0.0', coverage: '7.4.0' };
const mutInv = (testCommand, python) => uq.buildInvocation({ tool: 'mutator', bin: '/b', args: ['f'], testCommand }, { platform: 'linux', shell: 'sh', env: {}, python });

test('withInterpreter: python3 -m pytest diventa l\'interprete del progetto, node --test resta', () => {
  assert.deepEqual(mutInv('python3 -m pytest x', MUT_PY).args, ['--test-command', '/venv/bin/py -m pytest x', 'f']);
  assert.deepEqual(mutInv('python -m pytest x', MUT_PY).args, ['--test-command', '/venv/bin/py -m pytest x', 'f']);
  assert.deepEqual(mutInv('node --test t.cjs', MUT_PY).args, ['--test-command', 'node --test t.cjs', 'f']);
});

test('withInterpreter: senza python il comando resta uguale; comando non stringa non lancia', () => {
  assert.deepEqual(mutInv('python3 -m pytest x', undefined).args, ['--test-command', 'python3 -m pytest x', 'f']);
  assert.deepEqual(mutInv(undefined, MUT_PY).args, ['f']);
  const inv = uq.buildInvocation({ tool: 'mutator', bin: '/b', args: ['f'] }, { platform: 'linux', shell: 'sh', env: {}, testCommand: 'python3 -m pytest y', python: MUT_PY });
  assert.deepEqual(inv.args, ['--test-command', '/venv/bin/py -m pytest y', 'f']);
});

test('mayRemap: node con flag di rimappatura tiene tutti i test, senza flag li filtra', () => {
  const root = tmpDir('ub-py-');
  put(root, 'src/a.cjs', 'module.exports = 1;\n');
  put(root, 'tests/a.test.cjs', "require('../src/a.cjs');\n");
  put(root, 'tests/b.test.cjs', 'x\n');
  const tests = ['tests/a.test.cjs', 'tests/b.test.cjs'];
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'node', flags: ['--import=./x.mjs'] }), { selected: tests, excluded: [] });
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'node', flags: ['--no-warnings'] }).selected, ['tests/a.test.cjs']);
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'node', flags: [] }).selected, ['tests/a.test.cjs']);
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'node' }).selected, ['tests/a.test.cjs']);
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'vitest' }).selected, ['tests/a.test.cjs']);
  put(root, 'vitest.workspace.js', 'x\n');
  assert.deepEqual(selectTests(root, 'src/a.cjs', tests, { runner: 'vitest' }), { selected: tests, excluded: [] });
});

test('crapperCommand: solo pytest con crapper aggiunge --use-existing-coverage in testa', () => {
  const c = { tool: 'crapper', args: ['a', 'b'] };
  assert.deepEqual(uq.crapperCommand(c, { runner: 'pytest' }), { tool: 'crapper', args: ['--use-existing-coverage', 'a', 'b'] });
  assert.deepEqual(uq.crapperCommand({ tool: 'mutator', args: ['a'] }, { runner: 'pytest' }), { tool: 'mutator', args: ['a'] });
  assert.deepEqual(uq.crapperCommand(c, { runner: 'node' }), c);
});

function covEnv(statuses, writeLcov = true) {
  const root = tmpDir('ub-py-cov-');
  const lcov = path.join(root, 'target', 'coverage', 'python', 'lcov.info');
  const calls = [];
  const lines = [];
  let dataDir = null;
  const spawn = (cmd, args) => {
    calls.push({ cmd, args });
    const status = statuses[calls.length - 1];
    if (calls.length === 1) {
      const flag = args.find((a) => a.startsWith('--data-file='));
      dataDir = path.dirname(flag.slice('--data-file='.length));
      fs.writeFileSync(path.join(dataDir, 'extra.bin'), 'x');
    } else if (writeLcov !== null && status === 0) {
      fs.writeFileSync(lcov, writeLcov ? 'SF:src/m.py\nend_of_record\n' : '');
    }
    return { status };
  };
  const ctx = { spawn, out: (s) => lines.push(s), env: {}, python: { interpreter: 'py-x' } };
  const run = () => uq.generateLcov(root, { runner: 'pytest', files: ['src/m.py'] }, ['tests/test_m.py'], ctx);
  return { run, calls, lines, dir: () => dataDir };
}

test('pytestCoverageSteps: uscita 5 al primo giro, messaggio esatto e false', () => {
  const e = covEnv([5]);
  assert.equal(e.run(), false);
  assert.equal(e.calls.length, 1);
  assert.deepEqual(e.lines, ['pytest: nessun test raccolto in tests/test_m.py (exit 5): controlla nome del file e selettore']);
});

test('pytestCoverageSteps: uscita 1 al primo giro, false con un solo spawn', () => {
  const e = covEnv([1]);
  assert.equal(e.run(), false);
  assert.equal(e.calls.length, 1);
  assert.deepEqual(e.lines, []);
  assert.equal(e.calls[0].cmd, 'py-x');
});

test('pytestCoverageSteps: due giri a 0 e lcov scritto, true; lcov con uscita 1, false', () => {
  const ok = covEnv([0, 0]);
  assert.equal(ok.run(), true);
  assert.equal(ok.calls.length, 2);
  assert.equal(ok.calls[1].args.includes('lcov'), true);
  const bad = covEnv([0, 1]);
  assert.equal(bad.run(), false);
  assert.equal(bad.calls.length, 2);
});

test('pytestCoverageRun: la cartella temporanea caronte-cov-* sparisce anche con file dentro', () => {
  const e = covEnv([0, 0]);
  e.run();
  assert.match(path.basename(e.dir()), /^caronte-cov-/);
  assert.equal(fs.existsSync(e.dir()), false);
  const f = covEnv([1]);
  f.run();
  assert.equal(fs.existsSync(f.dir()), false);
});

const probeCtx = (res) => ({ spawn: () => res, env: {} });
const probeRun = (res) => {
  const ctx = probeCtx(res);
  const errors = uq.prereqErrors(ctx, { root: tmpDir('ub-py-probe-'), files: [] }, { runner: 'pytest', tests: ['tests/test_m.py'] });
  return { errors, ctx };
};

test('pythonProbe: res.error, uscita 1 e uscita 0 danno esiti distinti', () => {
  assert.deepEqual(probeRun({ error: new Error('x'), status: 0, stdout: '3.12.1 8.0.0 7.4.0' }).errors, ['interprete Python non trovato: crea .venv o rendi disponibile python3']);
  assert.deepEqual(probeRun({ status: 1, stderr: 'boom\n' }).errors, ['boom']);
  const ok = probeRun({ status: 0, stdout: '3.12.1 8.0.0 7.4.0\n' });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.ctx.python, { interpreter: process.platform === 'win32' ? 'python' : 'python3', version: '3.12.1', pytest: '8.0.0', coverage: '7.4.0' });
});

test('prereqErrors: chiede la copertura, vitest senza provider la lamenta', () => {
  const root = tmpDir('ub-py-vt-');
  put(root, 'node_modules/vitest/vitest.mjs', 'x\n');
  const errors = uq.prereqErrors({}, { root, files: [] }, { runner: 'vitest', tests: ['tests/a.test.js'] });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^copertura vitest non disponibile/);
});
