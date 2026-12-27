'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const runners = require(path.join(root, '.claude', 'routing', 'runners.cjs'));
const rules = require(path.join(root, '.claude', 'routing', 'rules.cjs'));

const CB = 'b/src/test/java/demo/CalcTest.java';
const CA = 'a/src/test/java/demo/AaTest.java';
const CR = 'src/test/java/demo/RootTest.java';
const NOT_FOUND = 'Maven non trovato: né mvnw né mvn sul PATH';
const M2_MISSING = 'Dipendenze Maven assenti in ~/.m2: esegui una volta mvn -B test nel progetto';
const SUFFIX = '-q -B -o test -Dsurefire.failIfNoSpecifiedTests=false -Dtest=demo.CalcTest -pl b -am';

// Cartella temporanea con percorso reale.
function tmp(name) {
  return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`)));
}

function touch(dir, rel) {
  const file = path.join(dir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
  return file;
}

// Progetto multi-modulo con eventuale wrapper.
function project(wrapper) {
  const dir = tmp('ub-java');
  for (const rel of [CB, CA, CR, 'parti/b/src/test/java/x/DeepTest.java']) touch(dir, rel);
  if (wrapper) touch(dir, wrapper);
  return dir;
}

// PATH simulato con gli eseguibili indicati.
function fakePath(names) {
  const dir = tmp('ub-bin');
  for (const n of names) touch(dir, n);
  return { PATH: dir };
}

const EMPTY_ENV = { PATH: tmp('ub-empty') };

test('rules: voce maven e nome del runner', () => {
  assert.deepEqual(rules.RUNNERS.maven, { prefix: ['mvn', 'test'], bin: null, pkg: null });
  assert.ok(Object.isFrozen(rules.RUNNERS.maven.prefix));
  assert.ok(runners.RUNNER_NAMES.includes('maven'));
});

const SELECTOR = [
  ['modulo', [CB], { modules: ['b'], classes: ['demo.CalcTest'] }],
  ['radice', [CR], { modules: [], classes: ['demo.RootTest'] }],
  ['due moduli', [CB, CA], { modules: ['b', 'a'], classes: ['demo.CalcTest', 'demo.AaTest'] }],
  ['modulo annidato', ['parti/b/src/test/java/x/DeepTest.java'], { modules: ['parti/b'], classes: ['x.DeepTest'] }],
  ['percorso con backslash', ['b\\src\\test\\java\\demo\\CalcTest.java'], { modules: ['b'], classes: ['demo.CalcTest'] }],
  ['radice e modulo', [CR, CB], { modules: [], classes: ['demo.RootTest', 'demo.CalcTest'] }],
  ['duplicati', [CB, CB], { modules: ['b'], classes: ['demo.CalcTest'] }],
];

for (const [name, tests, want] of SELECTOR) {
  test(`selettore: ${name}`, () => assert.deepEqual(runners.javaTestSelector(tests, root), want));
}

test('selettore: percorso assoluto sotto la radice', () => {
  const dir = project();
  assert.deepEqual(runners.javaTestSelector([path.join(dir, ...CB.split('/'))], dir), { modules: ['b'], classes: ['demo.CalcTest'] });
});

test('selettore: fuori da src/test/java', () => {
  for (const bad of ['b/src/main/java/demo/Calc.java', 'b/src/test/java/demo/CalcTest.kt', 'tests/a.js']) {
    assert.throws(() => runners.javaTestSelector([bad], root), new RegExp(`File di test Java fuori da src/test/java: ${bad.replace(/\./g, '\\.')}`));
  }
});

const LAUNCHER = [
  ['win32 con mvnw.cmd', 'win32', 'mvnw.cmd', [], { command: 'cmd.exe', prefix: ['/d', '/c', 'mvnw.cmd'] }],
  ['linux con mvnw', 'linux', 'mvnw', [], { command: 'sh', prefix: ['./mvnw'] }],
  ['linux con mvn sul PATH', 'linux', null, ['mvn'], { command: 'mvn', prefix: [] }],
  ['win32 con mvn.cmd sul PATH', 'win32', null, ['mvn.cmd'], { command: 'cmd.exe', prefix: ['/d', '/c', 'mvn'] }],
  ['linux: il wrapper vince su mvn', 'linux', 'mvnw', ['mvn'], { command: 'sh', prefix: ['./mvnw'] }],
  ['win32: mvnw non vale su linux', 'linux', 'mvnw.cmd', ['mvn'], { command: 'mvn', prefix: [] }],
];

for (const [name, platform, wrapper, bins, want] of LAUNCHER) {
  test(`launcher: ${name}`, () => {
    const dir = project(wrapper);
    assert.deepEqual(runners.mavenLauncher(dir, platform, fakePath(bins)), want);
  });
}

test('launcher: nessun Maven', () => {
  for (const platform of ['linux', 'win32']) {
    assert.throws(() => runners.mavenLauncher(project(), platform, EMPTY_ENV), new RegExp(NOT_FOUND));
  }
  assert.throws(() => runners.mavenLauncher(project(), 'linux', {}), new RegExp(NOT_FOUND));
});

test('executable: usa il launcher', () => {
  assert.equal(runners.executable('maven', project('mvnw'), 'linux'), 'sh');
  assert.equal(runners.executable('maven', project('mvnw.cmd'), 'win32'), 'cmd.exe');
});

const HOST_WRAPPER = process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw';
const HOST_PREFIX = process.platform === 'win32' ? ['/d', '/c', 'mvnw.cmd'] : ['./mvnw'];

test('runArgs: modulo con wrapper', () => {
  const args = runners.runArgs('maven', [CB], process.versions.node, project(HOST_WRAPPER));
  assert.deepEqual(args.slice(0, HOST_PREFIX.length), HOST_PREFIX);
  assert.equal(args.slice(HOST_PREFIX.length).join(' '), SUFFIX);
});

test('runArgs: radice senza -pl e due moduli con -pl a,b -am', () => {
  const dir = project(HOST_WRAPPER);
  const rootArgs = runners.runArgs('maven', [CR], null, dir).join(' ');
  assert.ok(rootArgs.endsWith('-Dtest=demo.RootTest'), rootArgs);
  assert.ok(!rootArgs.includes('-pl'));
  const two = runners.runArgs('maven', [CA, CB], null, dir).join(' ');
  assert.ok(two.endsWith('-Dtest=demo.AaTest,demo.CalcTest -pl a,b -am'), two);
});

test('runArgs: senza Maven solleva', () => {
  const old = process.env.PATH;
  process.env.PATH = EMPTY_ENV.PATH;
  try {
    assert.throws(() => runners.runArgs('maven', [CB], null, project()), new RegExp(NOT_FOUND));
  } finally {
    process.env.PATH = old;
  }
});

const ARGS_OK = ['demo.CalcTest', 'demo.A,demo.B', 'a/b#m*', 'x@1.0:y', 'ok-1_2'.replace('_', '.')];
const ARGS_BAD = ['demo Calc', 'a;b', 'a&b', '$x', 'a|b', "a'b", 'a`b'];

test('argomenti: ammessi', () => {
  for (const cls of ARGS_OK.filter((a) => !a.includes(','))) {
    const file = `b/src/test/java/${cls.replace(/[^A-Za-z0-9.]/g, 'x')}.java`;
    assert.doesNotThrow(() => runners.runArgs('maven', [file], null, project(HOST_WRAPPER)), cls);
  }
});

test('argomenti: rifiutati', () => {
  const dir = project(HOST_WRAPPER);
  for (const bad of ARGS_BAD) {
    const file = `b/src/test/java/demo/${bad}.java`;
    assert.throws(() => runners.runArgs('maven', [file], null, dir), new RegExp(`Argomento Maven non ammesso: -Dtest=demo\\.${bad.replace(/[$|]/g, '\\$&')}`), bad);
  }
  assert.throws(() => runners.runArgs('maven', ['bad mod/src/test/java/demo/T.java'], null, dir), /Argomento Maven non ammesso: bad mod/);
});

test('prerequisiti: m2, Maven e tutto presente', () => {
  const home = tmp('ub-home');
  const dir = project();
  const withMvn = fakePath(['mvn']);
  const msgs = (r) => r.map((m) => (typeof m === 'string' ? m : m.message));
  assert.deepEqual(msgs(runners.missingPrereqs(dir, 'maven', { home, env: withMvn, platform: 'linux' })), [M2_MISSING]);
  fs.mkdirSync(path.join(home, '.m2', 'repository'), { recursive: true });
  assert.deepEqual(runners.missingPrereqs(dir, 'maven', { home, env: withMvn, platform: 'linux' }), []);
  assert.deepEqual(msgs(runners.missingPrereqs(dir, 'maven', { home, env: EMPTY_ENV, platform: 'linux' })), [NOT_FOUND]);
  assert.deepEqual(msgs(runners.missingPrereqs(dir, 'maven', { home: tmp('ub-home'), env: EMPTY_ENV, platform: 'win32' })), [M2_MISSING, NOT_FOUND]);
  assert.deepEqual(runners.missingPrereqs(project('mvnw.cmd'), 'maven', { home, env: EMPTY_ENV, platform: 'win32' }), []);
});

test('bail: senza bail-runner, con arresto al primo fallimento', () => {
  const cmd = runners.bailCommand('maven', [CB]);
  assert.ok(!cmd.includes('bail-runner'));
  for (const part of ['-Dsurefire.skipAfterFailureCount=1', '-Dsurefire.runOrder=alphabetical', ' -o ', '-Dtest=demo.CalcTest', '-pl b -am']) {
    assert.ok(cmd.includes(part), part);
  }
  assert.ok(cmd.startsWith('mvn '));
  assert.throws(() => runners.bailCommand('maven', ['a.js']), /fuori da src\/test\/java/);
});

test('round trip: format e parse', () => {
  assert.equal(runners.formatTestCommand('maven', [CB, CA]), `mvn test ${CB} ${CA}`);
  assert.deepEqual(runners.parseTestCommand(runners.formatTestCommand('maven', [CB])), { runner: 'maven', tests: [CB] });
  for (const bad of ['mvn test', 'mvn test -Dx=1 a', 'mvn verify a', 'mvn', 'mvnw test a']) assert.equal(runners.parseTestCommand(bad), null, bad);
});

test('copertura: jacoco, test, report e selezione', () => {
  const dir = project(HOST_WRAPPER);
  const args = runners.coverageArgs('maven', [CB], ['b/src/main/java/demo/Calc.java'], dir, process.versions.node, null);
  const jacoco = 'org.jacoco:jacoco-maven-plugin:0.8.12';
  const at = (x) => args.indexOf(x);
  assert.ok(at(`${jacoco}:prepare-agent`) >= 0 && at(`${jacoco}:prepare-agent`) < at('test'));
  assert.ok(at('test') < at(`${jacoco}:report`));
  for (const a of ['-o', '-B', '-Dtest=demo.CalcTest', '-Dsurefire.failIfNoSpecifiedTests=false', '-pl', 'b', '-am']) assert.ok(args.includes(a), a);
  assert.ok(!runners.coverageArgs('maven', [CR], [], dir, null, null).includes('-pl'));
});

test('altri runner invariati', () => {
  assert.equal(runners.formatTestCommand('node', ['a']), 'node --test a');
  assert.equal(runners.bailCommand('jest', ['a']), 'node tools/ub-quality/bail-runner.cjs --runner=jest a');
  assert.deepEqual(runners.runArgs('pytest', ['t.py']), ['-m', 'pytest', '-p', 'no:cacheprovider', 't.py']);
  assert.equal(runners.executable('vitest', root, 'win32'), process.execPath);
  assert.equal(runners.runnerVersion(tmp('ub-java'), 'maven'), null);
});

test('bail: con radice usa il wrapper, senza radice mvn', () => {
  const dir = project('mvnw');
  const cmd = runners.bailCommand('maven', [CB], dir);
  if (process.platform !== 'win32') assert.ok(cmd.startsWith('sh ./mvnw -q -B'), cmd);
  assert.ok(cmd.includes('-Dsurefire.skipAfterFailureCount=1') && cmd.endsWith('-pl b -am'), cmd);
  assert.ok(runners.bailCommand('maven', [CB]).startsWith('mvn -q'));
  assert.equal(runners.JACOCO_VERSION, '0.8.12');
});

function report(dir, module, cls, attrs, ageMs = 0) {
  const prefix = module ? `${module}/` : '';
  const file = touch(dir, `${prefix}target/surefire-reports/TEST-${cls}.xml`);
  fs.writeFileSync(file, `<?xml version="1.0"?>\n<testsuite name="${cls}" ${attrs}>\n</testsuite>\n`);
  const when = new Date(Date.now() - ageMs);
  fs.utimesSync(file, when, when);
  return file;
}

test('cleanSurefire: toglie solo i report delle classi date', () => {
  const dir = tmp('ub-sf');
  const gone = report(dir, 'b', 'demo.CalcTest', 'tests="1" skipped="0"');
  const kept = report(dir, 'b', 'demo.OtherTest', 'tests="1" skipped="0"');
  const rootOne = report(dir, '', 'demo.RootTest', 'tests="1" skipped="0"');
  runners.cleanSurefire(dir, ['b'], ['demo.CalcTest']);
  assert.ok(!fs.existsSync(gone) && fs.existsSync(kept) && fs.existsSync(rootOne));
  runners.cleanSurefire(dir, [], ['demo.RootTest']);
  assert.ok(!fs.existsSync(rootOne));
  runners.cleanSurefire(dir, '', ['demo.RootTest']);
});

const NONE = (cls) => [`maven: nessun test eseguito in ${cls}: controlla nome della classe e modulo`];

test('surefireErrors: report nuovo con test eseguiti', () => {
  const dir = tmp('ub-sf');
  const start = Date.now() - 500;
  report(dir, 'b', 'demo.CalcTest', 'tests="3" errors="0" skipped="1" failures="0"');
  assert.deepEqual(runners.surefireErrors(dir, ['a', 'b'], ['demo.CalcTest'], start), []);
});

test('surefireErrors: mancante, vecchio, saltato, illeggibile', () => {
  const dir = tmp('ub-sf');
  const start = Date.now();
  assert.deepEqual(runners.surefireErrors(dir, ['b'], ['demo.CalcTest'], start), NONE('demo.CalcTest'));
  report(dir, 'b', 'demo.CalcTest', 'tests="2" skipped="0"', 10000);
  assert.deepEqual(runners.surefireErrors(dir, ['b'], ['demo.CalcTest'], start), NONE('demo.CalcTest'));
  report(dir, 'b', 'demo.CalcTest', 'tests="2" skipped="2"');
  assert.deepEqual(runners.surefireErrors(dir, ['b'], ['demo.CalcTest'], start), NONE('demo.CalcTest'));
  fs.writeFileSync(path.join(dir, 'b', 'target', 'surefire-reports', 'TEST-demo.CalcTest.xml'), 'non xml');
  assert.deepEqual(runners.surefireErrors(dir, ['b'], ['demo.CalcTest'], start), NONE('demo.CalcTest'));
});

test('surefireErrors: radice, soglia al secondo e più classi', () => {
  const dir = tmp('ub-sf');
  const start = Date.now();
  report(dir, '', 'demo.RootTest', 'tests="1" skipped="0"');
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.RootTest', 'demo.Gone'], start), NONE('demo.Gone'));
  assert.deepEqual(runners.surefireErrors(dir, '', ['demo.RootTest'], start), []);
  report(dir, '', 'demo.RootTest', 'tests="1" skipped="0"', 3000);
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.RootTest'], start), NONE('demo.RootTest'));
});

// ---- testFileOf: dal pom e dal selector del piano al file .java
test('testFileOf: runner diverso da maven o file .java restituiscono file', () => {
  assert.equal(runners.testFileOf('/x', { runner: 'node', file: 'tests/a.test.cjs' }), 'tests/a.test.cjs');
  assert.equal(runners.testFileOf('/x', { runner: 'maven', file: CB, selector: 'demo.CalcTest' }), CB);
});

test('testFileOf: pom e selector con package, anche con #metodo, radice e modulo', () => {
  const t = (file, selector) => ({ runner: 'maven', file, selector });
  assert.equal(runners.testFileOf('/x', t('pom.xml', 'demo.CalcTest')), 'src/test/java/demo/CalcTest.java');
  assert.equal(runners.testFileOf('/x', t('b/pom.xml', 'demo.sub.CalcTest#add')), 'b/src/test/java/demo/sub/CalcTest.java');
});

test('testFileOf: selector senza package cerca sotto src/test/java del modulo', () => {
  const dir = tmp('tfo');
  touch(dir, 'b/src/test/java/demo/CalcTest.java');
  touch(dir, 'src/test/java/other/RootTest.java');
  touch(dir, 'src/test/java/dup/OneTest.java');
  touch(dir, 'src/test/java/dup2/OneTest.java');
  const t = (file, selector) => ({ runner: 'maven', file, selector });
  assert.equal(runners.testFileOf(dir, t('b/pom.xml', 'CalcTest#add')), 'b/src/test/java/demo/CalcTest.java');
  assert.equal(runners.testFileOf(dir, t('pom.xml', 'RootTest')), 'src/test/java/other/RootTest.java');
  const msg = (s) => `classe di test Maven non trovata o ambigua: ${s}: indica il nome completo con il package`;
  assert.throws(() => runners.testFileOf(dir, t('pom.xml', 'OneTest')), { message: msg('OneTest') });
  assert.throws(() => runners.testFileOf(dir, t('pom.xml', 'GoneTest#x')), { message: msg('GoneTest#x') });
  assert.throws(() => runners.testFileOf(dir, t('b/pom.xml', 'RootTest')), { message: msg('RootTest') });
});

// ---- surefireErrors: attributo mancante e report esattamente alla data di partenza
function writeReport(dir, xml, seconds) {
  const file = touch(dir, 'target/surefire-reports/TEST-demo.CalcTest.xml');
  fs.writeFileSync(file, xml);
  fs.utimesSync(file, seconds, seconds);
}

const NO_TEST_MSG = 'maven: nessun test eseguito in demo.CalcTest: controlla nome della classe e modulo';

test('surefireErrors: senza attributo skipped conta tutti i test', () => {
  const dir = tmp('ub-rep');
  writeReport(dir, '<testsuite name="demo.CalcTest" tests="1">', 1700000000);
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.CalcTest'], 1700000000500), []);
});

test('surefireErrors: report con la stessa data della partenza e valido, uno precedente no', () => {
  const dir = tmp('ub-rep');
  writeReport(dir, '<testsuite tests="2" skipped="0">', 1700000000);
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.CalcTest'], 1700000000999), []);
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.CalcTest'], 1700000001000), [NO_TEST_MSG]);
});

test('surefireErrors: senza attributo tests il report non conta test eseguiti', () => {
  const dir = tmp('ub-rep');
  writeReport(dir, '<testsuite skipped="0">', 1700000000);
  assert.deepEqual(runners.surefireErrors(dir, [], ['demo.CalcTest'], 1700000000000), [NO_TEST_MSG]);
});

// ---- mavenPrereqs senza opzioni: usa HOME, PATH e piattaforma del processo
test('prerequisiti: senza opzioni legge HOME e PATH del processo', () => {
  const saved = { HOME: process.env.HOME, PATH: process.env.PATH };
  const home = tmp('ub-home');
  const dir = project();
  try {
    process.env.HOME = home;
    process.env.PATH = tmp('ub-empty');
    const msgs = runners.missingPrereqs(dir, 'maven').map((m) => (typeof m === 'string' ? m : m.message));
    assert.deepEqual(msgs, process.platform === 'win32' ? msgs : [M2_MISSING, NOT_FOUND]);
    assert.ok(msgs.length >= 1);
    process.env.PATH = fakePath(['mvn']).PATH;
    fs.mkdirSync(path.join(home, '.m2', 'repository'), { recursive: true });
    if (process.platform !== 'win32') assert.deepEqual(runners.missingPrereqs(dir, 'maven'), []);
  } finally {
    process.env.HOME = saved.HOME;
    process.env.PATH = saved.PATH;
  }
});

// ---- mavenClassFile senza root: cerca dalla cartella corrente
test('testFileOf: senza root cerca dalla cartella corrente', () => {
  const dir = project();
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    assert.equal(runners.testFileOf('', { runner: 'maven', file: 'b/pom.xml', selector: 'CalcTest' }), CB);
    assert.equal(runners.testFileOf(undefined, { runner: 'maven', file: 'pom.xml', selector: 'RootTest' }), CR);
    assert.throws(() => runners.testFileOf('', { runner: 'maven', file: 'pom.xml', selector: 'NoTest' }), /non trovata o ambigua: NoTest/);
  } finally {
    process.chdir(cwd);
  }
});
