'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const runners = require(path.join(root, '.claude', 'routing', 'runners.cjs'));
const bail = require(path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs'));
const BAIL_JS = path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs');
const PRESERVE = '--preserve-symlinks --preserve-symlinks-main';
const V = 'node_modules/vitest/vitest.mjs';
const J = 'node_modules/jest/bin/jest.js';

function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ub-runners-'))); }
function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
// Finto eseguibile: scrive gli argomenti ricevuti in argv.json e esce con il codice di FAKE_EXIT.
const FAKE = "process.getBuiltinModule('fs').appendFileSync('argv.jsonl', JSON.stringify(process.argv.slice(2)) + '\\n'); process.exit(Number(process.env.FAKE_EXIT || 0));\n";
function project(extra = {}) {
  const dir = tmp();
  write(path.join(dir, V), FAKE);
  write(path.join(dir, J), FAKE);
  for (const [name, text] of Object.entries(extra)) write(path.join(dir, name), text);
  return dir;
}
function calls(dir) {
  const file = path.join(dir, 'argv.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
}
function launch(dir, script, args, env = {}) {
  return spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
}

test('API: sette export e RUNNER_NAMES', () => {
  for (const name of ['parseTestCommand', 'formatTestCommand', 'runArgs', 'coverageArgs', 'missingPrereqs', 'runnerVersion', 'bailCommand']) {
    assert.equal(typeof runners[name], 'function', name);
  }
  assert.deepEqual(runners.RUNNER_NAMES, ['node', 'vitest', 'jest', 'pytest', 'maven']);
});

test('parseTestCommand e formatTestCommand: tre runner e inverso', () => {
  assert.deepEqual(runners.parseTestCommand('node --test a.js b.js'), { runner: 'node', tests: ['a.js', 'b.js'], flags: [] });
  assert.deepEqual(runners.parseTestCommand('node --test --watch a'), { runner: 'node', tests: ['a'], flags: ['--watch'] });
  assert.deepEqual(runners.parseTestCommand(`node ${V} run a.test.ts`), { runner: 'vitest', tests: ['a.test.ts'] });
  assert.deepEqual(runners.parseTestCommand(`node ${J} --runInBand --runTestsByPath a b`), { runner: 'jest', tests: ['a', 'b'] });
  assert.equal(runners.formatTestCommand('node', ['a']), 'node --test a');
  assert.equal(runners.formatTestCommand('vitest', ['a', 'b']), `node ${V} run a b`);
  assert.equal(runners.formatTestCommand('jest', ['a']), `node ${J} --runInBand --runTestsByPath a`);
  assert.throws(() => runners.formatTestCommand('x', ['a']), /runner non registrato: x/);
});

test('parseTestCommand: rifiuti', () => {
  for (const bad of [undefined, null, 42, '', 'node', 'node --test', `node ${V} run`, `node ${V} run --coverage a`,
    `node ${V} a`, `node ${J} --runTestsByPath a`, `node ${J} --runInBand --runTestsByPath -x a`, 'npx vitest run a', 'node a.js']) {
    assert.equal(runners.parseTestCommand(bad), null, String(bad));
  }
});

test('bailCommand: node identico a oggi, altri con --runner', () => {
  assert.equal(runners.bailCommand('node', ['a.test.cjs', 'b.test.cjs']), 'node tools/ub-quality/bail-runner.cjs a.test.cjs b.test.cjs');
  assert.equal(runners.bailCommand('vitest', ['a']), 'node tools/ub-quality/bail-runner.cjs --runner=vitest a');
  assert.equal(runners.bailCommand('jest', ['a', 'b']), 'node tools/ub-quality/bail-runner.cjs --runner=jest a b');
});

test('runArgs e tsFlags: Node 22.10, 22.24, 23.6 e 20.0', () => {
  assert.deepEqual(runners.runArgs('node', ['a.js'], '20.0.0'), ['--test', 'a.js']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '22.10.0'), ['--experimental-strip-types', '--test', 'a.test.ts']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts', 'b.mts'], '22.10.0'), ['--experimental-strip-types', '--test', 'a.test.ts', 'b.mts']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '22.24.0'), ['--test', 'a.test.ts']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '23.6.0'), ['--test', 'a.test.ts']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '24.0.0'), ['--test', 'a.test.ts']);
  assert.throws(() => runners.runArgs('node', ['a.test.ts'], '23.0.0'));
  assert.throws(() => runners.runArgs('node', ['a.test.ts'], '20.0.0'));
  assert.deepEqual(runners.runArgs('vitest', ['a.ts'], '20.0.0'), [V, 'run', 'a.ts']);
  assert.deepEqual(runners.runArgs('jest', ['a.ts'], '20.0.0'), [J, '--runInBand', '--runTestsByPath', 'a.ts']);
  assert.throws(() => runners.runArgs('x', ['a'], '22.24.0'), /non registrato/);
});

test('coverageArgs: node con tsFlags su test e sorgenti', () => {
  const lcov = ['--test', '--experimental-test-coverage', '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info'];
  assert.deepEqual(runners.coverageArgs('node', ['a.test.js'], ['a.js'], '/x', '22.24.0'), [...lcov, 'a.test.js']);
  assert.deepEqual(runners.coverageArgs('node', ['a.test.js'], ['a.ts'], '/x', '22.10.0'), ['--experimental-strip-types', ...lcov, 'a.test.js']);
  assert.deepEqual(runners.coverageArgs('node', ['a.test.ts'], ['a.js'], '/x', '22.10.0'), ['--experimental-strip-types', ...lcov, 'a.test.ts']);
});

test('coverageArgs: vitest con v8, istanbul, entrambi; jest', () => {
  const dir = tmp();
  const base = [V, 'run', 't.ts', '--coverage.enabled', '--coverage.reporter=lcovonly', '--coverage.reportsDirectory=coverage', '--coverage.include=s.ts'];
  assert.deepEqual(runners.coverageArgs('vitest', ['t.ts'], ['s.ts'], dir, '22.24.0'), base);
  fs.mkdirSync(path.join(dir, 'node_modules', '@vitest', 'coverage-istanbul'), { recursive: true });
  assert.deepEqual(runners.coverageArgs('vitest', ['t.ts'], ['s.ts'], dir, '22.24.0'), [...base, '--coverage.provider=istanbul']);
  fs.mkdirSync(path.join(dir, 'node_modules', '@vitest', 'coverage-v8'), { recursive: true });
  assert.deepEqual(runners.coverageArgs('vitest', ['t.ts'], ['s.ts'], dir, '22.24.0'), base);
  assert.deepEqual(runners.coverageArgs('jest', ['t'], ['s', 'u'], dir, '22.24.0'),
    [J, '--runInBand', '--runTestsByPath', 't', '--coverage', '--coverageReporters=lcovonly', '--coverageDirectory=coverage', '--collectCoverageFrom=s', '--collectCoverageFrom=u']);
});

test('missingPrereqs: messaggi esatti', () => {
  const empty = tmp();
  const full = project();
  const cov = path.join(full, 'node_modules', '@vitest', 'coverage-v8');
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.js'], nodeVersion: '20.0.0' }), []);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { nodeVersion: '20.0.0' }), []);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.ts'], nodeVersion: '22.5.9' }), ['Node 22.5.9 non esegue TypeScript: serve Node >= 22.6']);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.mts'], nodeVersion: '20.1.0' }), ['Node 20.1.0 non esegue TypeScript: serve Node >= 22.6']);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.cts'], nodeVersion: '22.6.0' }), []);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.js'], nodeVersion: '20.1.0' }), []);
  assert.deepEqual(runners.missingPrereqs(empty, 'node', { files: ['a.tsx'], nodeVersion: '22.24.0' }), ['node --test non esegue .tsx: usa vitest o jest']);
  assert.deepEqual(runners.missingPrereqs(empty, 'vitest', { coverage: true }), [
    'vitest non trovato: manca node_modules/vitest/vitest.mjs nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)',
    'copertura vitest non disponibile: serve @vitest/coverage-v8 o @vitest/coverage-istanbul nel progetto (Caronte non installa dipendenze)']);
  assert.deepEqual(runners.missingPrereqs(empty, 'vitest'), [
    'vitest non trovato: manca node_modules/vitest/vitest.mjs nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)']);
  assert.deepEqual(runners.missingPrereqs(full, 'vitest', { coverage: true }).length, 1);
  fs.mkdirSync(cov, { recursive: true });
  assert.deepEqual(runners.missingPrereqs(full, 'vitest', { coverage: true }), []);
  assert.deepEqual(runners.missingPrereqs(empty, 'jest'), [
    'jest non trovato: manca node_modules/jest/bin/jest.js nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)']);
  assert.deepEqual(runners.missingPrereqs(full, 'jest', {}), []);
  assert.throws(() => runners.missingPrereqs(full, 'x'), /non registrato/);
});

test('runnerVersion: null per node, versione letta, null se assente o rotto', () => {
  const dir = tmp();
  assert.equal(runners.runnerVersion(dir, 'node'), null);
  assert.equal(runners.runnerVersion(dir, 'vitest'), null);
  write(path.join(dir, 'node_modules', 'vitest', 'package.json'), '{"version":"2.1.4"}');
  write(path.join(dir, 'node_modules', 'jest', 'package.json'), '{"version":3}');
  assert.equal(runners.runnerVersion(dir, 'vitest'), '2.1.4');
  assert.equal(runners.runnerVersion(dir, 'jest'), null);
  write(path.join(dir, 'node_modules', 'jest', 'package.json'), 'non json');
  assert.equal(runners.runnerVersion(dir, 'jest'), null);
  assert.throws(() => runners.runnerVersion(dir, 'x'), /non registrato/);
});

test('bail-runner: --runner=vitest e --runner=jest finti, un file alla volta', () => {
  const dir = project();
  const r = launch(dir, BAIL_JS, ['--runner=vitest', 'a.test.ts', 'b.test.ts']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(calls(dir), [['run', 'a.test.ts'], ['run', 'b.test.ts']]);
  const j = project();
  assert.equal(launch(j, BAIL_JS, ['--runner=jest', 'a.test.js']).status, 0);
  assert.deepEqual(calls(j), [['--runInBand', '--runTestsByPath', 'a.test.js']]);
});

test('bail-runner: argomenti del figlio e stop al primo fallimento (con deps)', () => {
  const seen = [];
  const spawn = (cmd, args) => { seen.push(args); return { status: args.at(-1) === 'b' ? 3 : 0 }; };
  assert.equal(bail.run(['--runner=vitest', 'a', 'b', 'c'], {}, { spawn }), 3);
  assert.deepEqual(seen, [[V, 'run', 'a'], [V, 'run', 'b']]);
  assert.equal(bail.run(['--runner=vitest'], {}, { spawn }), 2);
});

test('bail-runner: runner sconosciuto esce 2 con messaggio', () => {
  const dir = project();
  const r = launch(dir, BAIL_JS, ['--runner=x', 'a.test.cjs']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /runner non registrato: x/);
  const none = launch(dir, BAIL_JS, []);
  assert.equal(none.status, 2);
});

test('bail-runner senza opzione: node come oggi', () => {
  const dir = project({ 'a.test.cjs': "require('node:test').test('x', () => {});\n" });
  const r = launch(dir, BAIL_JS, ['a.test.cjs']);
  assert.equal(r.status, 0, r.stderr);
});

test('bail-runner: registro assente via deps (C1)', () => {
  const seen = [];
  const msgs = [];
  const deps = { registry() { throw new Error('manca'); }, spawn: (c, a) => { seen.push(a); return { status: 0 }; }, err: (m) => msgs.push(m) };
  assert.equal(bail.run(['a.test.js', 'b.mjs', 'c.cjs'], {}, deps), 0);
  assert.deepEqual(seen, [['--test', 'a.test.js'], ['--test', 'b.mjs'], ['--test', 'c.cjs']]);
  assert.equal(bail.run(['a.test.ts'], {}, deps), 2);
  assert.equal(bail.run(['--runner=vitest', 'a.test.js'], {}, deps), 2);
  assert.equal(bail.run(['a.test.js', 'b.ts'], {}, deps), 2);
  assert.match(msgs[0], /^registro dei runner non trovato: .*runners\.cjs\n$/);
  assert.equal(seen.length, 3);
});

// Copia con link simbolici al bail-runner e al registro.
function linkedCopy(withClaude, withRules = withClaude) {
  const dir = project({ 'a.test.cjs': "require('node:test').test('x', () => {});\n" });
  fs.mkdirSync(path.join(dir, 'tools', 'ub-quality'), { recursive: true });
  fs.symlinkSync(BAIL_JS, path.join(dir, 'tools', 'ub-quality', 'bail-runner.cjs'));
  if (withClaude) {
    fs.mkdirSync(path.join(dir, '.claude', 'routing'), { recursive: true });
    fs.symlinkSync(path.join(root, '.claude', 'routing', 'runners.cjs'), path.join(dir, '.claude', 'routing', 'runners.cjs'));
  }
  if (withRules) {
    fs.mkdirSync(path.join(dir, '.claude', 'routing'), { recursive: true });
    fs.symlinkSync(path.join(root, '.claude', 'routing', 'rules.cjs'), path.join(dir, '.claude', 'routing', 'rules.cjs'));
  }
  return dir;
}

test('bail-runner da copia con link simbolici e preserve-symlinks (caso 17)', { skip: process.platform === 'win32' }, () => {
  const dir = linkedCopy(true);
  const script = path.join(dir, 'tools', 'ub-quality', 'bail-runner.cjs');
  const env = { NODE_OPTIONS: PRESERVE };
  assert.equal(launch(dir, script, ['--runner=jest', 'a.test.cjs'], env).status, 0);
  assert.deepEqual(calls(dir), [['--runInBand', '--runTestsByPath', 'a.test.cjs']]);
  assert.equal(launch(dir, script, ['a.test.cjs'], env).status, 0);
  assert.equal(launch(dir, script, ['--runner=x', 'a.test.cjs'], env).status, 2);
});

test('bail-runner da copia senza .claude: vitest exit 2, node con .js funziona', { skip: process.platform === 'win32' }, () => {
  const dir = linkedCopy(false);
  const script = path.join(dir, 'tools', 'ub-quality', 'bail-runner.cjs');
  const env = { NODE_OPTIONS: PRESERVE };
  const v = launch(dir, script, ['--runner=vitest', 'a.test.cjs'], env);
  assert.equal(v.status, 2);
  assert.match(v.stderr, /registro dei runner non trovato: /);
  assert.equal(calls(dir).length, 0);
  assert.equal(launch(dir, script, ['a.test.cjs'], env).status, 0);
});

test('bail-runner: runners.cjs presente e rules.cjs assente equivale a registro assente', { skip: process.platform === 'win32' }, () => {
  const dir = linkedCopy(true, false);
  const script = path.join(dir, 'tools', 'ub-quality', 'bail-runner.cjs');
  const env = { NODE_OPTIONS: PRESERVE };
  const v = launch(dir, script, ['--runner=vitest', 'a.test.cjs'], env);
  assert.equal(v.status, 2);
  assert.match(v.stderr, /registro dei runner non trovato: /);
  assert.equal(calls(dir).length, 0);
  assert.equal(launch(dir, script, ['a.test.cjs'], env).status, 0);
});

test('nativeTypeScript: Node 22.18.0 nativo, 22.17.0 con flag', () => {
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '22.18.0'), ['--test', 'a.test.ts']);
  assert.deepEqual(runners.runArgs('node', ['a.test.ts'], '22.17.0'), ['--experimental-strip-types', '--test', 'a.test.ts']);
});

test('bail-runner: figlio ucciso (status null) esce 1', () => {
  assert.equal(bail.run(['a.test.js'], {}, { spawn: () => ({ status: null }) }), 1);
});

test('bail-runner: cartella temporanea br-* durante l\'esecuzione, rimossa dopo', () => {
  const base = tmp();
  let during = null;
  const spawn = () => { during = fs.readdirSync(base).filter((n) => n.startsWith('br-')); return { status: 0 }; };
  assert.equal(bail.run(['a.test.js'], { UB_BAIL_TMP: base }, { spawn }), 0);
  assert.equal(during.length, 1);
  assert.deepEqual(fs.readdirSync(base).filter((n) => n.startsWith('br-')), []);
});

test('bail-runner: ENOSPC restituisce 1, altro codice rilanciato', () => {
  const base = tmp();
  const failing = (code) => ({ ...fs, mkdtempSync() { throw Object.assign(new Error('boom'), { code }); } });
  const spawn = () => ({ status: 0 });
  const msgs = [];
  assert.equal(bail.run(['a.test.js'], { UB_BAIL_TMP: base }, { fs: failing('ENOSPC'), spawn, err: (m) => msgs.push(m) }), 1);
  assert.deepEqual(msgs, ['boom\n']);
  assert.throws(() => bail.run(['a.test.js'], { UB_BAIL_TMP: base }, { fs: failing('EACCES'), spawn }), /boom/);
});

test('rules: le tabelle annidate sono congelate', () => {
  const rules = require(path.join(root, '.claude', 'routing', 'rules.cjs'));
  assert.ok(Object.isFrozen(rules));
  assert.ok(Object.isFrozen(rules.RUNNERS));
  assert.ok(Object.isFrozen(rules.RUNNERS.node));
  assert.ok(Object.isFrozen(rules.RUNNERS.node.prefix));
  assert.ok(Object.isFrozen(rules.TS_MAP));
  assert.ok(Object.isFrozen(rules.TS_MAP['.js']));
  assert.ok(Object.isFrozen(rules.OPAQUE));
});
