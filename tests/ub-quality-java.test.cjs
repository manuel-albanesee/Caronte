'use strict';
// Maven in ub-quality: pulizia, copertura JaCoCo, versioni, passo lintJava, mutator (B1-B10).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const uq = require('../tools/ub-quality/ub-quality.cjs');
const { put, tmpDir } = require('./helpers/lint-fixture.cjs');

const MVN = spawnSync('mvn', ['-v'], { encoding: 'utf8' });
const REPORT = 'target/surefire-reports/TEST-demo.CalcTest.xml';
const JACOCO = 'target/site/jacoco/jacoco.xml';
const SUITE = '<testsuite tests="2" skipped="0"></testsuite>';
const MVN_V = 'Apache Maven 3.9.6 (abc)\nMaven home: /x\nJava version: 17.0.9, vendor: Test\n';

function javaRoot(prefix) {
  const root = tmpDir(prefix);
  put(root, 'mvnw', '#!/bin/sh\n');
  put(root, 'mvnw.cmd', '@echo off\r\n');
  put(root, 'src/main/java/demo/Calc.java', 'package demo; class Calc {}\n');
  put(root, 'src/test/java/demo/CalcTest.java', 'package demo; class CalcTest {}\n');
  return root;
}

// Spawn finto: registra le chiamate e, per il lancio di copertura, scrive i report.
function fakeSpawn(root, { status = 0, surefire = true, jacoco = true, probe = { status: 0, stdout: MVN_V } } = {}) {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    if (args.includes('-v')) return probe;
    if (surefire) put(root, REPORT.replace(/^/, ''), SUITE);
    if (jacoco) put(root, JACOCO, '<report/>');
    return { status };
  };
  return { calls, spawn };
}

function ctxOf(root, spawn, over = {}) {
  const logDir = path.join(root, '.icm', 'p', 'output', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const lines = [];
  return { lines, ctx: { out: (l) => lines.push(l), spawn, env: { X: '1' }, logDir, workers: 5, exists: () => true, ...over } };
}

const OPTS = (root) => ({ root, runner: 'maven', receipt: '.icm/p', files: ['src/main/java/demo/Calc.java'], testCommand: 'mvn test' });
const TESTS = ['src/test/java/demo/CalcTest.java'];

// ---- B1 pulizia ----

test('cleanJavaCoverage: toglie solo i prodotti del modulo e del report della classe', () => {
  const T = tmpDir('uq-j-clean-');
  for (const f of ['b/target/jacoco.exec', 'b/target/site/jacoco/jacoco.xml', 'b/target/mutation-workers/w1',
    'b/target/surefire-reports/TEST-demo.CalcTest.xml', 'b/target/surefire-reports/TEST-demo.OtherTest.xml',
    'b/target/classes/A.class', 'a/target/jacoco.exec', 'target/jacoco.exec']) put(T, f, 'x');
  uq.cleanJavaCoverage(T, ['b'], ['demo.CalcTest']);
  for (const gone of ['b/target/jacoco.exec', 'b/target/site/jacoco', 'b/target/mutation-workers', 'b/target/surefire-reports/TEST-demo.CalcTest.xml']) {
    assert.equal(fs.existsSync(path.join(T, gone)), false, gone);
  }
  for (const kept of ['b/target/surefire-reports/TEST-demo.OtherTest.xml', 'b/target/classes/A.class', 'a/target/jacoco.exec', 'target/jacoco.exec']) {
    assert.equal(fs.existsSync(path.join(T, kept)), true, kept);
  }
  uq.cleanJavaCoverage(T, [], ['demo.RootTest']);
  assert.equal(fs.existsSync(path.join(T, 'target/jacoco.exec')), false);
});

// ---- B2 report JaCoCo ----

test('jacocoCoverage: percorsi e sha per modulo, errore se il report manca', () => {
  const T = tmpDir('uq-j-cov-');
  put(T, 'b/' + JACOCO, '<report/>');
  const cov = uq.jacocoCoverage(T, ['b']);
  assert.equal(cov.format, 'jacoco');
  assert.deepEqual(cov.files.map((f) => f.path), ['b/target/site/jacoco/jacoco.xml']);
  assert.match(cov.files[0].sha256, /^[0-9a-f]{64}$/);
  assert.throws(() => uq.jacocoCoverage(T, ['a', 'b']), /^Error: Report JaCoCo assente dopo il lancio: a\/target\/site\/jacoco\/jacoco\.xml$/);
  put(T, JACOCO, '<report/>');
  assert.equal(uq.jacocoCoverage(T, []).files[0].path, JACOCO);
});

test('surefireErrors: report mancante o vecchio e verde falso, report nuovo e vuoto di errori', () => {
  const T = tmpDir('uq-j-sf-');
  const msg = 'maven: nessun test eseguito in demo.CalcTest: controlla nome della classe e modulo';
  assert.deepEqual(uq.surefireErrors(T, [], ['demo.CalcTest'], Date.now() - 5000), [msg]);
  put(T, REPORT, SUITE);
  assert.deepEqual(uq.surefireErrors(T, [], ['demo.CalcTest'], Date.now() - 5000), []);
  assert.deepEqual(uq.surefireErrors(T, [], ['demo.CalcTest'], Date.now() + 60000), [msg]);
  put(T, REPORT, '<testsuite tests="2" skipped="2"></testsuite>');
  assert.deepEqual(uq.surefireErrors(T, [], ['demo.CalcTest'], Date.now() - 5000), [msg]);
});

// ---- B3 moduli ----

test('coverageModules: test e sorgenti insieme, senza doppioni, ordinati', () => {
  const mods = uq.coverageModules(['b/src/test/java/x/T.java', 'src/test/java/y/T.java'], ['b/src/main/java/x/A.java', 'a/c/src/main/java/A.java', 'pom.xml']);
  assert.deepEqual(mods, ['', 'a/c', 'b']);
});

// ---- B4 lancio ----

test('mavenCoverageRun: lancio riuscito, salva la copertura con il log copiato', () => {
  const root = javaRoot('uq-j-run-');
  const { calls, spawn } = fakeSpawn(root);
  const { ctx, lines } = ctxOf(root, spawn);
  assert.equal(uq.mavenCoverageRun(root, OPTS(root), TESTS, ctx), true, lines.join('\n'));
  assert.equal(calls.length, 1);
  const [cmd, ...first] = process.platform === 'win32' ? ['cmd.exe', '/d', '/c', 'mvnw.cmd'] : ['sh', './mvnw'];
  assert.equal(calls[0].cmd, cmd);
  assert.deepEqual(calls[0].args.slice(0, first.length), first);
  assert.equal(calls[0].opts.cwd, root);
  assert.equal(calls[0].opts.stdio, 'inherit');
  assert.deepEqual(calls[0].opts.env, { X: '1' });
  const f = ctx.coverage.files[0];
  assert.equal(f.path, JACOCO);
  assert.equal(f.log, '.icm/p/output/logs/jacoco-1.xml');
  assert.equal(fs.readFileSync(path.join(root, f.log), 'utf8'), '<report/>');
});

test('mavenCoverageRun: uscita diversa da 0, verde falso e report JaCoCo mancante danno false', () => {
  const root = javaRoot('uq-j-fail-');
  let r = fakeSpawn(root, { status: 1 });
  let c = ctxOf(root, r.spawn);
  assert.equal(uq.mavenCoverageRun(root, OPTS(root), TESTS, c.ctx), false);
  r = fakeSpawn(root, { surefire: false });
  fs.rmSync(path.join(root, 'target'), { recursive: true, force: true });
  c = ctxOf(root, r.spawn);
  assert.equal(uq.mavenCoverageRun(root, OPTS(root), TESTS, c.ctx), false);
  assert.match(c.lines.join('\n'), /nessun test eseguito in demo\.CalcTest/);
  r = fakeSpawn(root, { jacoco: false });
  c = ctxOf(root, r.spawn);
  assert.equal(uq.mavenCoverageRun(root, OPTS(root), TESTS, c.ctx), false);
  assert.match(c.lines.join('\n'), /Report JaCoCo assente dopo il lancio: target\/site\/jacoco\/jacoco\.xml/);
});

test('mavenCoverageRun: test nella radice e in un modulo, il report del modulo conta', () => {
  const root = javaRoot('uq-j-mix-');
  put(root, 'b/src/main/java/b/B.java', 'package b; class B {}\n');
  put(root, 'b/src/test/java/b/BTest.java', 'package b; class BTest {}\n');
  const spawn = () => {
    put(root, REPORT, SUITE);
    put(root, 'b/target/surefire-reports/TEST-b.BTest.xml', SUITE);
    put(root, JACOCO, '<report/>');
    put(root, `b/${JACOCO}`, '<report/>');
    return { status: 0 };
  };
  const { ctx, lines } = ctxOf(root, spawn);
  const o = { ...OPTS(root), files: ['src/main/java/demo/Calc.java', 'b/src/main/java/b/B.java'] };
  assert.equal(uq.mavenCoverageRun(root, o, [...TESTS, 'b/src/test/java/b/BTest.java'], ctx), true, lines.join('\n'));
  assert.deepEqual(ctx.coverage.files.map((f) => f.path), [JACOCO, `b/${JACOCO}`]);
});

test('generateCoverage: maven non crea ne toglie coverage/ (withCoverageDir)', () => {
  const root = javaRoot('uq-j-dir-');
  put(root, 'coverage/keep.txt', 'k');
  uq.withCoverageDir(root, () => put(root, 'coverage/lcov.info', 'x'), 'maven');
  assert.equal(fs.existsSync(path.join(root, 'coverage/keep.txt')), true);
  assert.equal(fs.existsSync(path.join(root, 'coverage/lcov.info')), true);
  fs.rmSync(path.join(root, 'coverage'), { recursive: true });
  uq.withCoverageDir(root, () => 1, 'maven');
  assert.equal(fs.existsSync(path.join(root, 'coverage')), false);
});

// ---- B5 ordine copertura e lint ----

test('lintAndCoverage: con maven la copertura gira prima del lint, con node dopo', () => {
  const root = javaRoot('uq-j-ord-');
  const r = fakeSpawn(root);
  const c = ctxOf(root, r.spawn);
  assert.equal(uq.lintAndCoverage(c.ctx, OPTS(root), TESTS), 1);
  assert.equal(r.calls.length, 1, 'copertura eseguita');
  assert.match(c.lines.join('\n'), /lint non eseguito: review\.json assente/);
  const n = ctxOf(root, r.spawn);
  put(root, 'tests/a.test.ts', 'x');
  r.calls.length = 0;
  assert.equal(uq.lintAndCoverage(n.ctx, { ...OPTS(root), runner: 'node', files: ['src/a.ts'] }, ['tests/a.test.ts']), 1);
  assert.equal(r.calls.length, 0, 'il lint ferma prima della copertura');
});

// ---- B7 versioni ----

test('javaProbe: un solo spawn di Maven con -v e versioni lette', () => {
  const root = javaRoot('uq-j-probe-');
  const { calls, spawn } = fakeSpawn(root);
  const res = uq.javaProbe({ spawn, env: {}, exists: () => true }, root);
  assert.deepEqual(res.errors, []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args[calls[0].args.length - 1], '-v');
  assert.deepEqual(res.java, { version: '17.0.9', maven: '3.9.6', jacoco: '0.8.12', spotbugs: '4.10.5' });
});

test('javaProbe: versioni non leggibili danno errore di prerequisito', () => {
  const root = javaRoot('uq-j-probe2-');
  for (const probe of [{ status: 0, stdout: 'Apache Maven 3.9.6\n' }, { status: 0, stdout: 'Java version: 17,' }, { status: 1, stdout: MVN_V }, { error: new Error('x') }]) {
    const { spawn } = fakeSpawn(root, { probe });
    assert.deepEqual(uq.javaProbe({ spawn, env: {} }, root).errors, ['versioni di Maven o Java non leggibili']);
  }
});

test('prereqErrors: con maven riporta il probe e imposta ctx.java', () => {
  const root = javaRoot('uq-j-pre-');
  const home = tmpDir('uq-j-home-');
  const { spawn } = fakeSpawn(root, { probe: { status: 0, stdout: 'niente' } });
  const ctx = { spawn, env: {} };
  withHome(home, () => {
    const errors = uq.prereqErrors(ctx, { root, files: [] }, { runner: 'maven', tests: TESTS });
    assert.ok(errors.length > 0);
  });
});

// Un solo caso reale: salta se mvn non c'e'.
test('javaProbe reale con mvn', { skip: MVN.error || MVN.status !== 0 ? 'mvn assente' : false }, () => {
  const root = tmpDir('uq-j-real-');
  const res = uq.javaProbe({ spawn: spawnSync, env: process.env }, root);
  assert.deepEqual(res.errors, []);
  assert.match(res.java.maven, /^\d+\./);
  assert.match(res.java.version, /^\d+/);
});

// Caso reale: progetto temporaneo con pom a un modulo, JaCoCo vero; salta se mvn non c'e'.
const REAL_POM = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><groupId>demo</groupId><artifactId>root</artifactId><version>1</version><packaging>pom</packaging><modules><module>a</module></modules>'
  + '<properties><maven.compiler.release>17</maven.compiler.release><project.build.sourceEncoding>UTF-8</project.build.sourceEncoding></properties>'
  + '<dependencies><dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><version>5.11.4</version><scope>test</scope></dependency></dependencies>'
  + '<build><pluginManagement><plugins><plugin><artifactId>maven-surefire-plugin</artifactId><version>3.5.2</version></plugin></plugins></pluginManagement></build></project>';
const REAL_MODULE_POM = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><parent><groupId>demo</groupId><artifactId>root</artifactId><version>1</version></parent><artifactId>a</artifactId></project>';

test('mavenCoverageRun reale con mvn: produce jacoco.xml del modulo', { skip: MVN.error || MVN.status !== 0 ? 'mvn assente' : false }, () => {
  const root = tmpDir('uq-j-mvn-');
  put(root, 'pom.xml', REAL_POM);
  put(root, 'a/pom.xml', REAL_MODULE_POM);
  put(root, 'a/src/main/java/a/A.java', 'package a; public class A { public static int add(int x, int y) { return x + y; } }\n');
  put(root, 'a/src/test/java/a/ATest.java', 'package a; import org.junit.jupiter.api.*; class ATest { @Test void t() { Assertions.assertEquals(3, A.add(1, 2)); } }\n');
  const { ctx, lines } = ctxOf(root, spawnSync, { env: process.env });
  const o = { root, runner: 'maven', receipt: '.icm/p', files: ['a/src/main/java/a/A.java'], testCommand: 'mvn test' };
  assert.equal(uq.mavenCoverageRun(root, o, ['a/src/test/java/a/ATest.java'], ctx), true, lines.join('\n'));
  assert.equal(ctx.coverage.files[0].path, `a/${JACOCO}`);
  assert.match(fs.readFileSync(path.join(root, ctx.coverage.files[0].log), 'utf8'), /<report/);
});

// ---- B10 lintJava ----

test('LINT_STEPS: il terzo passo lintJava riconosce .java, non .py', () => {
  const step = uq.LINT_STEPS.find((s) => s.key === 'lintJava');
  assert.ok(step.ext.test('A.java') && !step.ext.test('a.py'));
  assert.match(step.install, /lint-tools\.cjs install spotbugs/);
  assert.equal(step.timeout, 660000);
  assert.equal(step.log, 'lint-java.log');
});

function lintEnv(prefix) {
  const root = javaRoot(prefix);
  put(root, '.icm/p/output/review.json', JSON.stringify({ baseCommit: 'a'.repeat(40) }));
  const seen = [];
  const out = JSON.stringify({ analyzer: 'spotbugs', tool: 't', rulesSha256: 'r', base: 'a'.repeat(40), files: ['f'], new: [], old: [], fixed: [], excepted: [] });
  const spawn = (cmd, args, opts) => { seen.push(opts); return { status: 0, stdout: out, stderr: '' }; };
  return { root, seen, ctx: { out: () => {}, spawn, exists: () => true }, o: { root, receipt: '.icm/p', files: [] } };
}

test('lintStep: lintJava usa il suo timeout, gli altri passi quello base', () => {
  const e = lintEnv('uq-j-lint-');
  const java = uq.LINT_STEPS.find((s) => s.key === 'lintJava');
  assert.equal(uq.lintStep(e.ctx, e.o, ['src/test/java/demo/CalcTest.java'], java).code, 0);
  assert.equal(e.seen[0].timeout, 660000);
  put(e.root, 'a.py', 'x');
  uq.lintStep(e.ctx, e.o, ['a.py'], uq.LINT_STEPS[1]);
  assert.equal(e.seen[1].timeout, 180000);
});

test('lintPhase: senza file Java il passo lintJava e saltato e non entra in ctx', () => {
  const e = lintEnv('uq-j-lint2-');
  put(e.root, 'a.py', 'x');
  const o = { ...e.o, files: ['a.py'] };
  assert.equal(uq.lintPhase(e.ctx, o, []), 0);
  assert.equal('lintJava' in e.ctx, false);
  const withJava = lintEnv('uq-j-lint3-');
  assert.equal(uq.lintPhase(withJava.ctx, { ...withJava.o, files: ['src/main/java/demo/Calc.java'] }, TESTS), 0);
  assert.equal(withJava.ctx.lintJava.analyzer, 'spotbugs');
});

// ---- B8 B9 mutator e giro canonico ----

test('crapperCommand e selectTests: maven riusa la copertura e tiene tutti i test', () => {
  const root = javaRoot('uq-j-sel-');
  const c = { tool: 'crapper', args: ['a'] };
  assert.deepEqual(uq.crapperCommand(c, { runner: 'maven' }), { tool: 'crapper', args: ['--use-existing-coverage', 'a'] });
  const tests = ['src/test/java/demo/A.java', 'src/test/java/demo/B.java'];
  assert.deepEqual(uq.selectTests(root, 'src/main/java/demo/Calc.java', tests, { runner: 'maven' }), { selected: tests, excluded: [] });
});

test('workersFor: al massimo 2 worker con maven', () => {
  assert.equal(uq.workersFor('maven', 8), 2);
  assert.equal(uq.workersFor('maven', 1), 1);
  assert.equal(uq.workersFor('node', 8), 8);
});

test('isCanonical: maven e canonico anche con comando diverso, executed dalle righe e timeouts null', () => {
  const k = { o: { runner: 'maven', testCommand: 'mvn test' } };
  const sel = { command: 'sh ./mvnw -q test' };
  assert.equal(uq.isCanonical(k, sel), true);
  assert.equal(uq.isCanonical({ o: { runner: 'node', testCommand: 'a' } }, sel), false);
  const canonical = uq.isCanonical(k, sel);
  assert.equal(uq.timeoutsOf('start 1\nstart 2\n', canonical), null);
  const text = 'KILLED Calc.java:3 x\nSURVIVED Calc.java:4 y\n';
  assert.equal(uq.executedOf({ bail: '', text, plan: { mode: 'full', lines: null }, canonical }), 2);
  assert.equal(uq.executedOf({ bail: '', text, plan: { mode: 'incremental', lines: null }, canonical }), null);
  assert.deepEqual(uq.canonicalPlan({ mode: 'incremental', lines: [3], reuse: null }, canonical), { mode: 'lines', lines: [3], reuse: null });
});

test('buildReceipt: con maven riporta coverage jacoco, java e lintJava senza lcov', () => {
  const root = tmpDir('uq-j-rec-');
  put(root, '.icm/run.json', JSON.stringify({ stages: [{ id: '04', contract: '.icm/p/CONTEXT.md', inputs: [], outputs: [] }] }));
  const coverage = { format: 'jacoco', files: [{ path: JACOCO, sha256: 'a'.repeat(64), log: 'l' }] };
  const java = { version: '17', maven: '3.9', jacoco: '0.8.12', spotbugs: '4.10.5' };
  const r = uq.buildReceipt(root, '.icm/p', { files: [], testCommand: 'mvn test', results: {}, startedAt: 1, coverage, java, lintJava: { analyzer: 'spotbugs' } });
  assert.deepEqual(r.coverage, coverage);
  assert.deepEqual(r.java, java);
  assert.equal(r.lintJava.analyzer, 'spotbugs');
});

// ---- dryer: copie e canarino Java ----

const JAVA_CANARY = '__caronte_canary__.java';
const TS_CANARY_J = '__caronte_canary__.ts';
const PY_CANARY_J = '__caronte_canary__.py';
const putAll = (root, files) => {
  files.forEach(([rel, text]) => put(root, rel, text));
  return files.map(([rel]) => rel);
};

test('dryer Java: copia senza suffisso, canarino in coda anche senza a capo finale, senza package', () => {
  const root = tmpDir('ub-jd-');
  const tmp = tmpDir('ub-jd-tmp-');
  const corpus = putAll(root, [['src/A.java', 'package a;\npublic class A {}'], ['src/b.cjs', 'y\n']]);
  const names = uq.makeCopies(tmp, root, corpus, ['src/A.java']);
  assert.equal(uq.copyName('src/A.java'), 'src/A.java');
  assert.deepEqual(names, ['src/A.java', 'src/b.cjs.ts', TS_CANARY_J, JAVA_CANARY]);
  const subject = fs.readFileSync(path.join(tmp, 'src', 'A.java'), 'utf8');
  assert.ok(subject.startsWith('package a;\npublic class A {}\nclass __CaronteDryCanary__ {\n'));
  const canary = fs.readFileSync(path.join(tmp, JAVA_CANARY), 'utf8');
  assert.equal(/^[ \t]*package\b/m.test(canary), false);
  assert.ok(canary.startsWith('class __CaronteDryCanary__ {'));
  assert.equal(subject.endsWith(canary), true);
});

test('dryer Java: progetto solo Java senza canarini TS e Python', () => {
  const root = tmpDir('ub-jd-');
  const tmp = tmpDir('ub-jd-tmp-');
  const names = uq.makeCopies(tmp, root, putAll(root, [['A.java', 'class A {}\n']]), []);
  assert.deepEqual(names, ['A.java', JAVA_CANARY]);
  assert.equal(fs.existsSync(path.join(tmp, TS_CANARY_J)), false);
  assert.equal(fs.existsSync(path.join(tmp, PY_CANARY_J)), false);
});

test('dryer Java: progetto senza Java senza canarino Java', () => {
  const root = tmpDir('ub-jd-');
  const tmp = tmpDir('ub-jd-tmp-');
  const names = uq.makeCopies(tmp, root, putAll(root, [['m.py', 'x = 1\n'], ['a.ts', 'let a;\n']]), ['m.py']);
  assert.deepEqual(names, ['m.py', 'a.ts', TS_CANARY_J, PY_CANARY_J]);
  assert.equal(fs.existsSync(path.join(tmp, JAVA_CANARY)), false);
});

test('canaryRead Java: solo canarino e soggetto della stessa famiglia', () => {
  const side = (file, start) => ({ file, start, end: start + 8 });
  const cand = (a, b) => ({ score: 1, left: a, right: b });
  const lines = new Map([['A.java', 2], ['a.cjs', 2], ['m.py', 2]]);
  assert.deepEqual([...uq.canaryRead([cand(side('A.java', 3), side(JAVA_CANARY, 1))], lines)], ['A.java']);
  assert.deepEqual([...uq.canaryRead([cand(side(JAVA_CANARY, 1), side('A.java', 3))], lines)], ['A.java']);
  assert.deepEqual([...uq.canaryRead([cand(side('A.java', 3), side(TS_CANARY_J, 1))], lines)], []);
  assert.deepEqual([...uq.canaryRead([cand(side('A.java', 3), side(PY_CANARY_J, 1))], lines)], []);
  assert.deepEqual([...uq.canaryRead([cand(side('a.cjs', 3), side(JAVA_CANARY, 1))], lines)], []);
  assert.deepEqual([...uq.canaryRead([cand(side('m.py', 3), side(JAVA_CANARY, 1))], lines)], []);
});

test('dryPairs Java: il lato canarino (file o righe oltre il soggetto) e escluso dalle coppie', () => {
  const root = tmpDir('ub-jd-');
  put(root, 'A.java', 'class A {}\nclass B {}\n');
  put(root, 'C.java', 'class C {}\nclass D {}\n');
  const lines = new Map([['A.java', 2], ['C.java', 2]]);
  const side = (file, start) => ({ file, start, end: start + 1 });
  const cands = [
    { score: 1, left: side('A.java', 3), right: side(JAVA_CANARY, 1) },
    { score: 1, left: side('A.java', 3), right: side('C.java', 1) },
    { score: 1, left: side('A.java', 1), right: side('C.java', 1) },
  ];
  const res = uq.dryPairs(root, cands, lines, null);
  assert.equal(res.pairs.length, 1);
  assert.equal(res.pairs[0].left.file, 'A.java');
  assert.equal(res.pairs[0].left.start, 1);
});

// ---- mutanti sopravvissuti: Maven ----

// Home finta: HOME su Linux, USERPROFILE su Windows.
function withHome(home, fn) {
  const names = ['HOME', 'USERPROFILE'];
  const before = names.map((n) => process.env[n]);
  names.forEach((n) => { process.env[n] = home; });
  try { return fn(); } finally {
    names.forEach((n, i) => {
      if (before[i] === undefined) delete process.env[n];
      else process.env[n] = before[i];
    });
  }
}

test('selectTests: pytest e maven tengono tutti i test, node senza flag e jest filtrano', () => {
  const root = tmpDir('uq-j-sel2-');
  put(root, 'src/a.cjs', 'module.exports = 1;\n');
  put(root, 'tests/a.test.cjs', "require('../src/a.cjs');\n");
  put(root, 'tests/b.test.cjs', 'x;\n');
  const tests = ['tests/a.test.cjs', 'tests/b.test.cjs'];
  for (const runner of ['pytest', 'maven']) {
    assert.deepEqual(uq.selectTests(root, 'src/a.cjs', tests, { runner }), { selected: tests, excluded: [] }, runner);
  }
  for (const runner of ['node', 'jest']) {
    assert.deepEqual(uq.selectTests(root, 'src/a.cjs', tests, { runner }).selected, ['tests/a.test.cjs'], runner);
  }
});

test('crapperCommand: il flag solo per crapper con pytest o maven', () => {
  const crapper = { tool: 'crapper', args: ['a'] };
  const flagged = { tool: 'crapper', args: ['--use-existing-coverage', 'a'] };
  assert.deepEqual(uq.crapperCommand(crapper, { runner: 'pytest' }), flagged);
  assert.deepEqual(uq.crapperCommand(crapper, { runner: 'maven' }), flagged);
  assert.deepEqual(uq.crapperCommand(crapper, { runner: 'node' }), crapper);
  const mutator = { tool: 'mutator', args: ['a'] };
  assert.deepEqual(uq.crapperCommand(mutator, { runner: 'pytest' }), mutator);
  assert.deepEqual(uq.crapperCommand(mutator, { runner: 'maven' }), mutator);
});

test('lintAndCoverage: copertura fallita con maven riporta il suo messaggio e ritorna 1 senza lint', () => {
  const root = javaRoot('uq-j-covfail-');
  const r = fakeSpawn(root, { status: 1 });
  const c = ctxOf(root, r.spawn);
  assert.equal(uq.lintAndCoverage(c.ctx, OPTS(root), TESTS), 1);
  assert.deepEqual(c.lines, ['copertura JaCoCo non generata: test falliti o report assente']);
});

test('lintAndCoverage: copertura fallita con pytest riporta il messaggio lcov', () => {
  const root = tmpDir('uq-j-covfail2-');
  const c = ctxOf(root, () => ({ status: 1 }), { python: { interpreter: 'python3' } });
  assert.equal(uq.lintAndCoverage(c.ctx, { root, runner: 'pytest', receipt: '.icm/p', files: ['m.txt'], testCommand: 'pytest' }, ['t.txt']), 1);
  assert.deepEqual(c.lines, ['copertura lcov non generata: test falliti o lcov assente']);
});

test('prereqErrors: spotbugs dal file lint-tools o di riserva, jacoco dal runner o di riserva', () => {
  const root = javaRoot('uq-j-ver-');
  const home = tmpDir('uq-j-ver-home-');
  put(home, '.m2/repository/x', 'x');
  const key = require.resolve('../tools/static-analysis/lint-tools.cjs');
  const runners = require('../.claude/routing/runners.cjs');
  const realExports = require.cache[key].exports;
  const realJacoco = runners.JACOCO_VERSION;
  const versions = (exists, exp, jacoco) => {
    require.cache[key].exports = exp;
    runners.JACOCO_VERSION = jacoco;
    const ctx = { spawn: fakeSpawn(root).spawn, env: {}, exists: () => exists };
    withHome(home, () => {
      assert.deepEqual(uq.prereqErrors(ctx, { root, files: [] }, { runner: 'maven', tests: TESTS }), []);
    });
    return ctx.java;
  };
  try {
    assert.deepEqual(versions(true, { SPOTBUGS_VERSION: '9.9.9' }, '8.8.8'), { version: '17.0.9', maven: '3.9.6', jacoco: '8.8.8', spotbugs: '9.9.9' });
    assert.equal(versions(false, { SPOTBUGS_VERSION: '9.9.9' }, undefined).spotbugs, '4.10.5');
    const fallback = versions(true, {}, undefined);
    assert.equal(fallback.spotbugs, '4.10.5');
    assert.equal(fallback.jacoco, '0.8.12');
  } finally {
    require.cache[key].exports = realExports;
    runners.JACOCO_VERSION = realJacoco;
  }
});

test('prereqErrors: maven con prerequisiti mancanti non lancia il probe; vitest chiede la copertura', () => {
  const root = tmpDir('uq-j-miss-');
  const home = tmpDir('uq-j-miss-home-');
  const calls = [];
  const ctx = { spawn: (...a) => { calls.push(a); return { status: 0, stdout: MVN_V }; }, env: {} };
  withHome(home, () => {
    const errors = uq.prereqErrors(ctx, { root, files: [] }, { runner: 'maven', tests: TESTS });
    assert.ok(errors.length > 0);
    assert.equal(calls.length, 0);
    assert.equal('java' in ctx, false);
    const vitest = uq.prereqErrors(ctx, { root, files: [] }, { runner: 'vitest', tests: ['a.test.ts'] });
    assert.ok(vitest.some((e) => /copertura vitest non disponibile/.test(e)), vitest.join('\n'));
  });
});

test('prereqErrors: node con prerequisiti mancanti aggiunge anche gli errori dei passi successivi', () => {
  const root = tmpDir('uq-j-nodeprq-');
  const ctx = { spawn: () => ({ status: 0 }), env: {} };
  const errors = uq.prereqErrors(ctx, { root, files: ['a.tsx'] }, { runner: 'node', tests: ['a.test.tsx'] });
  assert.ok(errors.length >= 1);
  assert.ok(errors.some((e) => /\.tsx/.test(e)), errors.join('\n'));
  const python = uq.prereqErrors({ spawn: () => ({ status: 1, stderr: 'no' }), env: {} }, { root, files: [] }, { runner: 'pytest', tests: ['t.py'] });
  assert.ok(python.length > 0);
});

test('lintStep: senza passo usa ESLint, maxBuffer pieno e rispetta ctx.exists', () => {
  const e = lintEnv('uq-j-lint4-');
  assert.deepEqual(uq.lintStep(e.ctx, e.o, ['a.py']), { code: 0, entry: { skipped: 'nessun file JS/TS' } });
  put(e.root, 'a.cjs', 'x');
  uq.lintStep(e.ctx, e.o, ['a.cjs']);
  assert.equal(e.seen[0].maxBuffer, 1 << 28);
  const lines = [];
  const ctx = { ...e.ctx, out: (l) => lines.push(l), exists: () => false };
  assert.equal(uq.lintStep(ctx, e.o, ['a.cjs']).code, 1);
  assert.match(lines[0], /tools\/static-analysis assente/);
  assert.equal(e.seen.length, 1);
});
