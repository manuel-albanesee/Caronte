'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const runners = require(path.join(root, '.claude', 'routing', 'runners.cjs'));
const rules = require(path.join(root, '.claude', 'routing', 'rules.cjs'));
const bail = require(path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs'));
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');

const PREFIX = 'python -m pytest -p no:cacheprovider';

test('rules: voce pytest e nome del runner', () => {
  assert.deepEqual(rules.RUNNERS.pytest, { prefix: ['python', '-m', 'pytest', '-p', 'no:cacheprovider'], bin: null, pkg: null });
  assert.ok(runners.RUNNER_NAMES.includes('pytest'));
});

test('rules: tabelle e array interni congelati', () => {
  assert.ok(Object.isFrozen(rules.RUNNERS));
  assert.ok(Object.isFrozen(rules.RUNNERS.pytest));
  assert.ok(Object.isFrozen(rules.RUNNERS.pytest.prefix));
  assert.ok(Object.isFrozen(rules.FOLLOWED));
  assert.equal(rules.RUNNERS.pytest.bin, null);
  assert.equal(rules.freeze, undefined);
});

test('parse: python e python3 danno lo stesso risultato', () => {
  const want = { runner: 'pytest', tests: ['t/test_a.py'] };
  assert.deepEqual(runners.parseTestCommand(`${PREFIX} t/test_a.py`), want);
  assert.deepEqual(runners.parseTestCommand(`python3 -m pytest -p no:cacheprovider t/test_a.py`), want);
});

test('parse: rifiuti', () => {
  for (const bad of [PREFIX, `${PREFIX} -x t/a.py`, `${PREFIX} t/a.py -k x`, 'python -m pytest t/a.py',
    'python t/a.py', 'python2 -m pytest -p no:cacheprovider a.py', 'pytest a.py', 'toString a', 'constructor -m']) {
    assert.equal(runners.parseTestCommand(bad), null, bad);
  }
});

test('format, runArgs, bailCommand, runnerVersion', () => {
  assert.equal(runners.formatTestCommand('pytest', ['t/test_a.py']), `${PREFIX} t/test_a.py`);
  assert.deepEqual(runners.runArgs('pytest', ['t/test_a.py']), ['-m', 'pytest', '-p', 'no:cacheprovider', 't/test_a.py']);
  assert.match(runners.bailCommand('pytest', ['a.py', 'b.py']), /--runner=pytest a\.py b\.py$/);
  assert.equal(runners.runnerVersion(tmpDir('ub-py-'), 'pytest'), null);
  assert.deepEqual(runners.missingPrereqs(tmpDir('ub-py-'), 'pytest', { coverage: true }), []);
});

test('runner esistenti invariati', () => {
  assert.equal(runners.formatTestCommand('node', ['a']), 'node --test a');
  assert.deepEqual(runners.parseTestCommand('node --test a.js'), { runner: 'node', tests: ['a.js'], flags: [] });
  assert.equal(runners.bailCommand('node', ['a']), 'node tools/ub-quality/bail-runner.cjs a');
  assert.equal(runners.bailCommand('jest', ['a']), 'node tools/ub-quality/bail-runner.cjs --runner=jest a');
});

test('executable: node, vitest e jest usano process.execPath', () => {
  for (const name of ['node', 'vitest', 'jest']) assert.equal(runners.executable(name, tmpDir('ub-py-'), 'win32'), process.execPath, name);
  assert.throws(() => runners.executable('x', tmpDir('ub-py-')), /runner non registrato: x/);
});

test('executable pytest: senza venv python3 su posix e python su win32', () => {
  const dir = tmpDir('ub-py-');
  assert.equal(runners.executable('pytest', dir, 'linux'), 'python3');
  assert.equal(runners.executable('pytest', dir, 'win32'), 'python');
  assert.equal(runners.executable('pytest', dir), process.platform === 'win32' ? 'python' : 'python3');
});

test('executable pytest: ordine dei venv', () => {
  const order = ['.venv/bin/python', 'venv/bin/python', '.venv/Scripts/python.exe', 'venv/Scripts/python.exe'];
  const dir = tmpDir('ub-py-');
  for (const rel of [...order].reverse()) {
    put(dir, rel, '');
    assert.equal(runners.executable('pytest', dir, 'linux'), rel);
    assert.equal(runners.executable('pytest', dir, 'win32'), rel);
  }
});

test('pytestCoverage: due comandi con data file e source', () => {
  const cov = runners.coverageArgs('pytest', ['tests/test_a.py'], ['calc.py', 'pkg/m.py', 'pkg/n.py', 'tests/test_a.py', 'conftest.py'], tmpDir('ub-py-'), '22.6.0', '/t/.coverage');
  assert.deepEqual(cov.run, ['-m', 'coverage', 'run', '--data-file=/t/.coverage', '--source=calc,pkg',
    '-m', 'pytest', '-p', 'no:cacheprovider', 'tests/test_a.py']);
  assert.deepEqual(cov.lcov, ['-m', 'coverage', 'lcov', '--data-file=/t/.coverage', '-o', 'target/coverage/python/lcov.info']);
});

test('pythonSources: radice, cartelle, test esclusi, backslash, ordine unico', () => {
  assert.equal(runners.pythonSources(['b.py', 'a.py', 'b.py']), 'a,b');
  assert.equal(runners.pythonSources(['src\\x.py', './src/y.py', 'test_z.py', 'z_test.py', 'tests/w.py', 'test/v.py']), 'src');
  assert.equal(runners.pythonSources([]), '');
});

function fakeDeps(calls, status = 0) {
  return { spawn: (exe, args, opt) => { calls.push({ exe, args, env: opt.env }); return { status }; }, err: () => {}, registry: () => runners };
}

test('bail-runner: lancia l\'interprete con PYTHONDONTWRITEBYTECODE e si ferma al primo errore', () => {
  const calls = [];
  const code = bail.run(['--runner=pytest', 'a.py', 'b.py'], {}, fakeDeps(calls, 5));
  assert.equal(code, 5);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].exe, process.platform === 'win32' ? 'python' : 'python3');
  assert.deepEqual(calls[0].args, ['-m', 'pytest', '-p', 'no:cacheprovider', 'a.py']);
  assert.equal(calls[0].env.PYTHONDONTWRITEBYTECODE, '1');
});

test('bail-runner: tutti i file se passano, node resta process.execPath senza variabile', () => {
  const calls = [];
  assert.equal(bail.run(['--runner=pytest', 'a.py', 'b.py'], {}, fakeDeps(calls)), 0);
  assert.equal(calls.length, 2);
  const other = [];
  assert.equal(bail.run(['a.test.js'], {}, fakeDeps(other)), 0);
  assert.equal(other[0].exe, process.execPath);
  assert.equal('PYTHONDONTWRITEBYTECODE' in other[0].env, false);
});

test('bail-runner: venv relativo risolto sulla cartella corrente', () => {
  const dir = tmpDir('ub-py-');
  put(dir, '.venv/bin/python', '');
  const before = process.cwd();
  process.chdir(dir);
  try {
    const calls = [];
    assert.equal(bail.run(['--runner=pytest', 'a.py'], {}, fakeDeps(calls)), 0);
    assert.equal(calls[0].exe, path.resolve('.venv/bin/python'));
    assert.ok(path.isAbsolute(calls[0].exe));
  } finally { process.chdir(before); }
});

function deadPid() { return spawnSync(process.execPath, ['-e', '']).pid; }

function killThrowing(code) { return () => { const e = new Error('x'); e.code = code; throw e; }; }

test('pidAlive: segnale 0 al pid dato; ESRCH finito, EPERM e nessun errore vivo', () => {
  const seen = [];
  assert.equal(bail.pidAlive(77, (...a) => { seen.push(a); }), true);
  assert.deepEqual(seen, [[77, 0]]);
  assert.equal(bail.pidAlive(77, killThrowing('ESRCH')), false);
  assert.equal(bail.pidAlive(77, killThrowing('EPERM')), true);
});

test('cleanStale: toglie la cartella di un processo finito anche con file dentro', () => {
  const base = tmpDir('ub-py-');
  put(base, 'br-dead/.owner', String(deadPid()));
  put(base, 'br-dead/sub/x.txt', 'x');
  bail.cleanStale(base, fs);
  assert.equal(fs.existsSync(path.join(base, 'br-dead')), false);
});

test('cleanStale: lascia pid vivo diverso, proprio pid, testo non numerico, 0, owner assente e altro prefisso', () => {
  const base = tmpDir('ub-py-');
  const dead = String(deadPid());
  put(base, 'br-alive/.owner', String(process.ppid));
  put(base, 'br-self/.owner', String(process.pid));
  put(base, 'br-text/.owner', 'abc');
  put(base, 'br-zero/.owner', '0');
  put(base, 'br-none/x.txt', 'x');
  put(base, 'zz-dead/.owner', dead);
  bail.cleanStale(base, fs);
  for (const n of ['br-alive', 'br-self', 'br-text', 'br-zero', 'br-none', 'zz-dead']) {
    assert.equal(fs.existsSync(path.join(base, n)), true, n);
  }
});

test('cleanStale: il pid di sé passato esplicitamente non viene tolto anche se finito', () => {
  const base = tmpDir('ub-py-');
  const dead = deadPid();
  put(base, 'br-me/.owner', String(dead));
  bail.cleanStale(base, fs, dead);
  assert.equal(fs.existsSync(path.join(base, 'br-me')), true);
  bail.cleanStale(base, fs);
  assert.equal(fs.existsSync(path.join(base, 'br-me')), false);
});
