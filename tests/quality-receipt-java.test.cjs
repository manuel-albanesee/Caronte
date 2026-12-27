'use strict';
// Ricevuta di qualita' con progetti Maven: impronta, test lanciati, copertura JaCoCo, versioni, timeouts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const qr = require('../.claude/routing/quality-receipt.cjs');
const runners = require('../.claude/routing/runners.cjs');
const { put, tmpDir, git, sha256 } = require('./helpers/lint-fixture.cjs');

const DIR = '.icm/r/04';
const LOGS = `${DIR}/output/logs`;
const JAVA_INFO = { version: '21.0.2', maven: '3.9.6', jacoco: '0.8.12', spotbugs: '4.10.5' };
const CLASS = 'demo.CalcTest';
const SRC_BODY = ['package demo;', 'public class Calc {', '  int add(int a, int b) { return a + b; }', '}', ''];
const JAVA_INCOMPLETE = 'ricevuta Java incompleta: mancano le versioni di Java, Maven, JaCoCo o SpotBugs; rigenera la ricevuta';

// Maven cerca ~/.m2/repository: la home di prova la contiene.
const HOME = tmpDir('qrj-home-');
fs.mkdirSync(path.join(HOME, '.m2', 'repository'), { recursive: true });
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
assert.equal(os.homedir(), HOME);

const prefixOf = (mod) => (mod ? `${mod}/` : '');
const moduleTags = (mods) => mods.map((m) => `<module>${m}</module>`).join('');
const modulesBlock = (mods) => (mods.length ? `<modules>${moduleTags(mods)}</modules>` : '');
const pomText = (mods) => `<project>${modulesBlock(mods)}</project>`;

// Progetto Maven con uno ('') o piu' moduli; il codice sta nell'ultimo modulo.
function project(mods) {
  const root = tmpDir('qrj-');
  const mod = mods.length ? mods[mods.length - 1] : '';
  const src = `${prefixOf(mod)}src/main/java/demo/Calc.java`;
  const tst = `${prefixOf(mod)}src/test/java/demo/CalcTest.java`;
  git(root, 'init', '-q');
  put(root, 'pom.xml', pomText(mods));
  put(root, 'mvnw', '#!/bin/sh\n');
  put(root, '.mvn/wrapper/maven-wrapper.properties', 'distributionUrl=x\n');
  for (const m of mods) put(root, `${m}/pom.xml`, pomText([]));
  put(root, '.icm/r/run.json', JSON.stringify({ stages: [{ id: '04', contract: `${DIR}/CONTEXT.md`, inputs: [], outputs: [src, tst] }] }));
  put(root, src, SRC_BODY.join('\n'));
  put(root, tst, 'package demo;\npublic class CalcTest {}\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  put(root, src, [...SRC_BODY.slice(0, 3), '  int twice(int a) { return a * 2; }', '}', ''].join('\n'));
  put(root, tst, 'package demo;\npublic class CalcTest { void t() {} }\n');
  return { root, mod, src, tst, command: runners.formatTestCommand('maven', [tst]) };
}

function jacocoXml(pkgs) {
  const body = pkgs.map(([pkg, file]) => `<package name="${pkg}"><sourcefile name="${file}"></sourcefile></package>`).join('');
  return `<?xml version="1.0"?><report name="x">${body}</report>`;
}

const reportXml = '<testsuite name="demo.CalcTest" tests="2" skipped="0" failures="0"></testsuite>';

// Spawn finto: git passa al vero; Maven registra la chiamata e, se richiesto, scrive il report surefire.
function fakeMaven(p, { status = 0, report = true } = {}) {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    if (cmd === 'git') return spawnSync(cmd, args, opts);
    calls.push({ cmd, args, opts });
    if (report) put(p.root, `${prefixOf(p.mod)}target/surefire-reports/TEST-${CLASS}.xml`, reportXml);
    return { status };
  };
  return { calls, spawn };
}

// Ricevuta v1 completa; `over` sostituisce campi, `xml` e' il contenuto del report JaCoCo del modulo.
function receipt(p, over = {}, xml = jacocoXml([['demo', 'Calc.java']])) {
  const tool = (n) => {
    put(p.root, `${LOGS}/${n}.log`, `${n}\n`);
    return { exit: 0, log: `${LOGS}/${n}.log`, logSha256: sha256(`${n}\n`) };
  };
  put(p.root, `${LOGS}/jacoco-1.xml`, xml);
  const fileEntry = (f) => ({ path: f, sha256: qr.sha256Text(fs.readFileSync(path.join(p.root, f))) });
  const jacocoPath = `${prefixOf(p.mod)}target/site/jacoco/jacoco.xml`;
  const q = {
    version: 1,
    testCommand: p.command,
    files: [p.src, p.tst].map(fileEntry),
    coverage: { format: 'jacoco', files: [{ path: jacocoPath, sha256: sha256(xml), log: `${LOGS}/jacoco-1.xml` }] },
    tools: { crapper: tool('crapper'), mutator: tool('mutator') },
    crap: [{ file: p.src, name: 'add', line: 3, endLine: 3, crap: 1 }, { file: p.src, name: 'twice', line: 4, endLine: 4, crap: 1 }],
    survivors: [],
    uncovered: [],
    java: JAVA_INFO,
    ...over,
  };
  put(p.root, `${DIR}/output/quality.json`, JSON.stringify(q));
}

function ready(mods, over, xml) {
  const p = project(mods);
  qr.review(p.root, DIR, { spawn: fakeMaven(p).spawn });
  receipt(p, over, xml);
  return p;
}

const verdict = (p, fake) => qr.check(p.root, DIR, [p.tst], { spawn: fake.spawn });
const has = (r, text) => r.reasons.some((x) => x.includes(text));
const MODS = [[], ['a', 'b']];
const label = (mods) => (mods.length ? 'due moduli' : 'un modulo');

test('C1 mavenFiles: wrapper, pom dei moduli e pom radice, ordinati; pom non elencati esclusi', () => {
  for (const mods of MODS) {
    const p = project(mods);
    put(p.root, 'extra/pom.xml', pomText([]));
    const expected = ['.mvn/wrapper/maven-wrapper.properties', ...mods.map((m) => `${m}/pom.xml`), 'pom.xml'];
    assert.deepEqual(qr.mavenFiles(p.root), expected, label(mods));
  }
});

test('C1 mavenFiles: moduli annidati, uscita dalla radice, pom assente e ciclo', () => {
  const root = tmpDir('qrj-mf-');
  put(root, 'pom.xml', '<modules><module>a</module><module>../fuori</module><module>assente</module><module>.</module></modules><!-- <modules><module>x</module></modules> -->');
  put(root, 'a/pom.xml', '<modules>\n<module> c </module></modules>');
  put(root, 'a/c/pom.xml', pomText([]));
  put(root, '../fuori-non-letto', '');
  assert.deepEqual(qr.mavenFiles(root), ['a/c/pom.xml', 'a/pom.xml', 'pom.xml']);
  assert.deepEqual(qr.mavenFiles(tmpDir('qrj-vuoto-')), []);
});

function printOf(p, over = {}) {
  const toolsDir = tmpDir('qrj-tools-');
  put(toolsDir, 'mutator/src/mutator/m.py', 'x = 1\n');
  const args = { root: p.root, source: p.src, tests: [p.tst], command: p.command, timeoutFactor: 2, runner: 'maven', java: JAVA_INFO, toolsDir };
  return qr.fingerprint({ ...args, ...over });
}

test('C2 impronta Maven: java e maven con gli hash dei file; un pom cambiato la rende diversa', () => {
  for (const mods of MODS) {
    const p = project(mods);
    const a = printOf(p);
    assert.deepEqual(a.java, JAVA_INFO);
    assert.deepEqual(Object.keys(a.maven), qr.mavenFiles(p.root));
    assert.equal(a.maven['pom.xml'], sha256(fs.readFileSync(path.join(p.root, 'pom.xml'))));
    const target = mods.length ? `${mods[0]}/pom.xml` : 'pom.xml';
    put(p.root, target, '<project><!-- cambiato --></project>');
    const b = printOf(p);
    assert.notDeepEqual(a.maven, b.maven, label(mods));
    const diff = qr.diffFingerprint(p.src, a, b).join('|');
    assert.match(diff, /impronta ricalcolata diversa \(.*\bmaven\b/, label(mods));
    assert.notDeepEqual(printOf(p, { java: { ...JAVA_INFO, maven: '3.9.7' } }).java, b.java);
  }
});

test('C2 senza Maven l impronta non ha java ne maven', () => {
  const p = project([]);
  for (const runner of [undefined, 'node', 'vitest', 'jest', 'pytest']) {
    const keys = Object.keys(printOf(p, { runner, java: JAVA_INFO }));
    assert.equal(keys.includes('java') || keys.includes('maven'), false, String(runner));
  }
  assert.deepEqual(Object.keys(printOf(p, { runner: 'node' })), ['mutator', 'source', 'command', 'node', 'timeoutFactor', 'tests', 'deps']);
});

test('C3 runTests Maven: radice passata a runArgs, classe pulita prima, esito verde con report nuovo', () => {
  for (const mods of MODS) {
    const p = ready(mods);
    put(p.root, `${prefixOf(p.mod)}target/surefire-reports/TEST-${CLASS}.xml`, '<testsuite tests="1" skipped="0"></testsuite>');
    const fake = fakeMaven(p);
    assert.deepEqual(verdict(p, fake), { ok: true, reasons: [] }, label(mods));
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.calls[0].cmd, runners.executable('maven', p.root));
    assert.deepEqual(fake.calls[0].args, runners.runArgs('maven', [p.tst], process.versions.node, p.root));
    assert.equal(fake.calls[0].opts.cwd, p.root);
  }
});

test('C3 verde falso: uscita 0 senza report nuovo, anche con report vecchio presente', () => {
  for (const mods of MODS) {
    const p = ready(mods);
    const old = path.join(p.root, `${prefixOf(p.mod)}target/surefire-reports/TEST-${CLASS}.xml`);
    put(p.root, `${prefixOf(p.mod)}target/surefire-reports/TEST-${CLASS}.xml`, reportXml);
    const past = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(old, past, past);
    const r = verdict(p, fakeMaven(p, { report: false }));
    assert.equal(has(r, `maven: nessun test eseguito in ${CLASS}: controlla nome della classe e modulo`), true, r.reasons.join('|'));
  }
});

test('C3 test nella radice e in un modulo: il report del modulo conta per il verde', () => {
  const p = project(['a', 'b']);
  put(p.root, 'src/test/java/demo/RootTest.java', 'package demo;\npublic class RootTest {}\n');
  const spawn = (cmd, args, opts) => {
    if (cmd === 'git') return spawnSync(cmd, args, opts);
    put(p.root, 'target/surefire-reports/TEST-demo.RootTest.xml', reportXml);
    put(p.root, `b/target/surefire-reports/TEST-${CLASS}.xml`, reportXml);
    return { status: 0 };
  };
  const quality = { testCommand: runners.formatTestCommand('maven', ['src/test/java/demo/RootTest.java', p.tst]) };
  assert.deepEqual(runners.javaTestSelector([p.tst, 'src/test/java/demo/RootTest.java'], p.root).modules, []);
  assert.deepEqual(qr.runTests(p.root, quality, ['src/test/java/demo/RootTest.java', p.tst], spawn), []);
});

test('C3 uscita diversa da 0: fallito e nessun errore di verde falso', () => {
  const p = ready([]);
  const r = verdict(p, fakeMaven(p, { status: 1, report: false }));
  assert.equal(has(r, 'maven fallito (exit 1)'), true, r.reasons.join('|'));
  assert.equal(has(r, 'nessun test eseguito'), false);
});

test('C4 copertura JaCoCo valida con uno e due moduli', () => {
  for (const mods of MODS) {
    const p = ready(mods);
    const r = verdict(p, fakeMaven(p));
    assert.deepEqual(r.reasons.filter((x) => x.includes('jacoco') || x.includes('JaCoCo')), [], label(mods));
  }
});

test('C4 log jacoco alterato o mancante', () => {
  for (const mods of MODS) {
    const p = ready(mods);
    put(p.root, `${LOGS}/jacoco-1.xml`, `${jacocoXml([['demo', 'Calc.java']])}<!-- x -->`);
    assert.equal(has(verdict(p, fakeMaven(p)), 'sha256 del log diverso dalla ricevuta'), true, label(mods));
    fs.rmSync(path.join(p.root, `${LOGS}/jacoco-1.xml`));
    assert.equal(has(verdict(p, fakeMaven(p)), 'log mancante'), true, label(mods));
  }
});

test('C4 sorgente assente dalla copertura, anche con lo stesso nome in un altro package', () => {
  for (const mods of MODS) {
    for (const xml of [jacocoXml([]), jacocoXml([['demo', 'Altro.java']]), jacocoXml([['other', 'Calc.java']])]) {
      const p = ready(mods, {}, xml);
      const r = verdict(p, fakeMaven(p));
      assert.equal(has(r, `${p.src} assente dalla copertura JaCoCo`), true, `${label(mods)} ${xml}`);
    }
  }
});

test('C4 il sorgente cercato nel report del proprio modulo, non in un altro', () => {
  const p = ready(['a', 'b']);
  const q = JSON.parse(fs.readFileSync(path.join(p.root, `${DIR}/output/quality.json`), 'utf8'));
  const xml = jacocoXml([]);
  put(p.root, `${LOGS}/jacoco-2.xml`, xml);
  q.coverage.files = [{ path: 'a/target/site/jacoco/jacoco.xml', sha256: sha256(xml), log: `${LOGS}/jacoco-2.xml` }, { ...q.coverage.files[0], path: 'b/target/site/jacoco/jacoco.xml' }];
  put(p.root, `${DIR}/output/quality.json`, JSON.stringify(q));
  assert.equal(has(verdict(p, fakeMaven(p)), 'assente dalla copertura JaCoCo'), false);
});

test('C4 formato jacoco con runner node, e formato diverso con Maven', () => {
  const node = ready([], { testCommand: `node --test ${project([]).tst}` });
  const r = qr.check(node.root, DIR, [], { spawn: fakeMaven(node).spawn });
  assert.equal(has(r, 'jacoco ammessa solo con il runner maven'), true, r.reasons.join('|'));
  const p = ready([], { coverage: { log: `${LOGS}/lcov.info`, sha256: 'x' } });
  assert.equal(has(verdict(p, fakeMaven(p)), 'il formato deve essere jacoco'), true);
});

test('C5 versioni Java mancanti con Maven: ricevuta incompleta', () => {
  const bad = [undefined, null, 'x', {}, { ...JAVA_INFO, version: '' }, { ...JAVA_INFO, maven: 3 }, { ...JAVA_INFO, jacoco: undefined }, { ...JAVA_INFO, spotbugs: '' }];
  for (const java of bad) {
    const p = ready([], { java });
    const r = verdict(p, fakeMaven(p));
    assert.deepEqual(r.reasons.filter((x) => x.includes('Java')), [JAVA_INCOMPLETE], JSON.stringify(java));
  }
  assert.deepEqual(qr.javaReasons({ testCommand: 'node --test tests/a.test.cjs' }), []);
  assert.deepEqual(qr.javaReasons({ testCommand: 'mvn test src/test/java/demo/CalcTest.java', java: JAVA_INFO }), []);
});

test('C6 timeouts con Maven deve essere null; il formato di executed non cambia', () => {
  const quality = { testCommand: 'mvn test src/test/java/demo/CalcTest.java' };
  assert.deepEqual(qr.timeoutReasons('f', { command: 'altro', timeouts: null }, quality), []);
  assert.deepEqual(qr.timeoutReasons('f', { command: quality.testCommand, timeouts: null }, quality), []);
  for (const timeouts of [0, 3, undefined]) {
    assert.deepEqual(qr.timeoutReasons('f', { command: 'altro', timeouts }, quality), ['f: timeouts deve essere null con Maven'], String(timeouts));
  }
  const node = { testCommand: 'node --test tests/a.test.cjs' };
  assert.deepEqual(qr.timeoutReasons('f', { command: 'altro', timeouts: 2 }, node), []);
  assert.equal(qr.timeoutReasons('f', { command: 'altro', timeouts: null }, node).length, 1);
});

// ---- dryer: lettura Java provabile ----

test('analyzedReason Java: .java letto e accettato, non letto o assente respinto', () => {
  assert.equal(qr.DRY_EXT.has('.java'), true);
  const f = 'src/A.java';
  assert.deepEqual(qr.dryAnalyzedReasons([f], { analyzed: [{ file: f, canary: true, nodeCheck: null }] }), []);
  assert.deepEqual(qr.dryAnalyzedReasons([f], { analyzed: [{ file: f, canary: false, nodeCheck: null }] }), [`dryer: canarino non letto in ${f}`]);
  assert.deepEqual(qr.dryAnalyzedReasons([f], { analyzed: [] }), [`dryer: ${f} assente da dry.analyzed`]);
  assert.deepEqual(qr.dryAnalyzedReasons(['x/f.rs'], { analyzed: [] }), ['dryer: lettura non provabile per .rs']);
});

test('planTests Maven: pom e selector diventano il file .java, senza doppioni; altri runner invariati', () => {
  const m = (file, selector) => ({ runner: 'maven', file, selector, because: 'copre' });
  const plan = { tests: [m('b/pom.xml', 'demo.CalcTest'), m('b/pom.xml', 'demo.CalcTest#add'), m('b/src/test/java/demo/XTest.java', 'demo.XTest')] };
  assert.deepEqual(qr.planTests(plan, undefined, '/nowhere'), ['b/src/test/java/demo/CalcTest.java', 'b/src/test/java/demo/XTest.java']);
  assert.deepEqual(qr.planTests(plan, ['b/src/test/java/demo/XTest.java'], '/nowhere'), ['b/src/test/java/demo/XTest.java']);
  assert.throws(() => qr.planTests(plan, ['b/pom.xml'], '/nowhere'), /tests fuori piano: b\/pom\.xml/);
  assert.deepEqual(qr.planTests({ tests: [{ runner: 'node', file: 'a.cjs' }] }), ['a.cjs']);
});

// ---- sopravvissuti: versione, toolsDir, copertura JaCoCo, moduli, timeouts ----

const rewriteQuality = (p, mutate) => {
  const file = path.join(p.root, DIR, 'output', 'quality.json');
  const q = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(q);
  fs.writeFileSync(file, JSON.stringify(q));
};
const NOT_SUPPORTED = 'versione della ricevuta non supportata';

test('S1 versione ricevuta: 0, 3 e 4 respinte con il solo motivo, 1 e 2 accettate', () => {
  for (const version of [0, 3, 4]) {
    const p = ready([], { version });
    assert.deepEqual(verdict(p, fakeMaven(p)).reasons, [`${NOT_SUPPORTED}: ${version}`], String(version));
  }
  for (const version of [1, 2]) {
    const p = ready([], { version });
    assert.equal(has(verdict(p, fakeMaven(p)), NOT_SUPPORTED), false, String(version));
  }
});

function toolsWith(name) {
  const d = tmpDir('qrj-tl-');
  put(d, `mutator/src/mutator/${name}.py`, name);
  return d;
}

test('S2 toolsDir: quello passato ha la precedenza su UB_TOOLS_DIR e senza si usa UB_TOOLS_DIR', () => {
  const p = ready([]);
  rewriteQuality(p, (q) => {
    q.version = 2;
    q.files[0].mutation = { mode: 'incremental' };
  });
  const saved = process.env.UB_TOOLS_DIR;
  process.env.UB_TOOLS_DIR = toolsWith('env');
  try {
    const run = (opts) => qr.check(p.root, DIR, [p.tst], { spawn: fakeMaven(p).spawn, ...opts });
    assert.equal(has(run({ toolsDir: tmpDir('qrj-vuoto-') }), 'impronta non ricalcolabile'), true);
    assert.equal(has(run({ toolsDir: toolsWith('arg') }), 'impronta non ricalcolabile'), false);
    const env = run({});
    assert.equal(has(env, 'impronta non ricalcolabile'), false);
    assert.equal(has(env, 'ricevuta non valida'), false);
  } finally {
    if (saved === undefined) delete process.env.UB_TOOLS_DIR;
    else process.env.UB_TOOLS_DIR = saved;
  }
});

test('S3 runTests: la copertura non e richiesta ai prerequisiti del runner', () => {
  const root = tmpDir('qrj-vt-');
  put(root, 'node_modules/vitest/vitest.mjs', '');
  const tests = ['tests/a.test.js'];
  const quality = { testCommand: runners.formatTestCommand('vitest', tests) };
  assert.deepEqual(qr.runTests(root, quality, tests, () => ({ status: 0 })), []);
});

const jacocoFiles = (files) => ({ coverage: { format: 'jacoco', files } });
const validJacocoEntry = (p) => ({ path: `${prefixOf(p.mod)}target/site/jacoco/jacoco.xml`, sha256: sha256(jacocoXml([['demo', 'Calc.java']])), log: `${LOGS}/jacoco-1.xml` });
const ABSENT = 'assente dalla copertura JaCoCo';

test('S4 jacoco: file senza package non conta come presente, anche se il testo iniziale combacia', () => {
  const xml = 'name="demo"<sourcefile name="Calc.java"></sourcefile>';
  const p = ready([], {}, xml);
  const r = verdict(p, fakeMaven(p));
  assert.equal(has(r, `${p.src} ${ABSENT}`), true, r.reasons.join('|'));
});

test('S5 jacoco: report del modulo non dichiarato o con log non testuale, nessuna eccezione', () => {
  for (const mods of MODS) {
    const p = project(mods);
    const other = { ...validJacocoEntry(p), path: 'altro/jacoco.xml' };
    const noLog = { path: validJacocoEntry(p).path, sha256: 'x', log: 5 };
    for (const files of [[], [other], [noLog]]) {
      const q = ready(mods, jacocoFiles(files));
      const r = verdict(q, fakeMaven(q));
      assert.equal(has(r, 'ricevuta non valida'), false, r.reasons.join('|'));
      assert.equal(has(r, `${q.src} ${ABSENT}`), true, r.reasons.join('|'));
    }
  }
});

test('S6 jacoco: voce non oggetto, senza path o senza log stringa ha un motivo ciascuna', () => {
  const VOCE = 'copertura jacoco: voce senza path o log';
  const bad = [null, 'x', 7, { path: 5, log: 'l' }, { path: 'p', log: 5 }, { log: 'l' }, { path: 'p' }];
  for (const e of bad) {
    const p = project([]);
    const q = ready([], jacocoFiles([e, validJacocoEntry(p)]));
    const r = verdict(q, fakeMaven(q));
    assert.equal(has(r, 'ricevuta non valida'), false, JSON.stringify(e));
    assert.deepEqual(r.reasons.filter((x) => x.includes('voce senza')), [VOCE], JSON.stringify(e));
  }
});

test('S7 mavenFiles: i moduli ".." e fuori dalla radice non entrano, anche con un pom esistente', () => {
  const base = tmpDir('qrj-out-');
  const root = path.join(base, 'proj');
  fs.mkdirSync(root);
  put(root, 'pom.xml', '<modules><module>..</module><module>../sib</module><module>../../x</module></modules>');
  put(base, 'pom.xml', pomText([]));
  put(base, 'sib/pom.xml', pomText([]));
  assert.deepEqual(qr.mavenFiles(root), ['pom.xml']);
});

test('S8 timeouts con comando diverso dal canonico: intero >= 0; con il canonico solo null', () => {
  const quality = { testCommand: 'node --test tests/a.test.cjs' };
  const canon = 'f: timeouts deve essere null con il comando canonico';
  const other = 'f: timeouts deve essere un intero >= 0 con un comando diverso dal canonico';
  const run = (command, timeouts) => qr.timeoutReasons('f', { command, timeouts }, quality);
  assert.deepEqual(run(quality.testCommand, null), []);
  for (const t of [0, 1, 3]) assert.deepEqual(run(quality.testCommand, t), [canon], String(t));
  for (const t of [0, 1, 5]) assert.deepEqual(run('altro', t), [], String(t));
  for (const t of [-1, 1.5, '2', null, undefined]) assert.deepEqual(run('altro', t), [other], String(t));
});

// ---- planTarget con piano Java/Maven ----
const PLAN_J = '5b0e8d7a-1c2f-4a3b-9d4e-6f7a8b9c0d1e';

// Piano con sorgente e test Java; la baseline e' l'albero del commit base.
function javaPlan(p, over = {}) {
  const rel = path.join('.git', 'claude-routing-work', PLAN_J);
  const dir = path.join(p.root, rel);
  const baseline = git(p.root, 'rev-parse', 'HEAD^{tree}');
  const tests = [{ runner: 'maven', file: p.tst, because: 'copre' }];
  put(p.root, path.join(rel, 'plan.json'), JSON.stringify({ id: PLAN_J, files: [p.src, p.tst], tests, baseline, ...over }));
  return { dir: fs.realpathSync.native(dir), out: path.join(fs.realpathSync.native(dir), 'quality', 'output'), baseline };
}

function planReview(p, fake) {
  const w = javaPlan(p);
  const rev = qr.review(p.root, null, { plan: PLAN_J, spawn: fake.spawn });
  receipt(p);
  fs.renameSync(path.join(p.root, DIR, 'output', 'quality.json'), path.join(w.out, 'quality.json'));
  return { w, rev };
}

test('P1 review con piano Java: review.json nella cartella del piano, stage, base e file Java', () => {
  const p = project([]);
  const w = javaPlan(p);
  const rev = qr.review(p.root, null, { plan: PLAN_J, spawn: fakeMaven(p).spawn });
  assert.equal(fs.realpathSync.native(path.dirname(rev.file || path.join(w.out, 'review.json'))), w.out);
  const data = JSON.parse(fs.readFileSync(path.join(w.out, 'review.json'), 'utf8'));
  assert.equal(data.stage, PLAN_J);
  assert.equal(data.baseCommit, w.baseline);
  assert.deepEqual(data.files.map((f) => f.path).sort(), [p.src, p.tst].sort());
  assert.equal(fs.existsSync(path.join(p.root, DIR, 'output', 'review.json')), false);
});

test('P2 check con piano Java: base uguale alla baseline, test Maven del piano lanciati', () => {
  const p = project([]);
  const fake = fakeMaven(p);
  planReview(p, fake);
  const r = qr.check(p.root, null, undefined, { plan: PLAN_J, spawn: fake.spawn });
  assert.deepEqual(r, { ok: true, reasons: [] });
  assert.equal(fake.calls.length > 0, true);
});

test('P3 piano senza file Java diversi dalla base: niente da misurare', () => {
  const p = project([]);
  git(p.root, 'add', '-A');
  git(p.root, 'commit', '-q', '-m', 'tutto');
  javaPlan(p);
  assert.throws(() => qr.review(p.root, null, { plan: PLAN_J, spawn: fakeMaven(p).spawn }), /nessun file di codice del piano .* differisce dalla base/);
});

test('P4 recheck: baseCommit alterato respinto con la baseline del piano o con il riferimento light', () => {
  const p = project([]);
  const fake = fakeMaven(p);
  const { w } = planReview(p, fake);
  const file = path.join(w.out, 'review.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const MSG = 'baseCommit di review.json non corrisponde alla base ammessa';
  const verdictWith = (over) => {
    fs.writeFileSync(file, JSON.stringify({ ...data, ...over }));
    return qr.check(p.root, null, undefined, { plan: PLAN_J, spawn: fake.spawn });
  };
  const plain = verdictWith({ baseCommit: 'a'.repeat(40) });
  assert.equal(plain.ok, false);
  assert.equal(plain.reasons.some((x) => x.includes(`${MSG} (baseline del piano)`)), true);
  git(p.root, 'update-ref', `refs/caronte/light/${PLAN_J}`, 'HEAD');
  const light = verdictWith({ baseRef: `light:${PLAN_J}`, baseCommit: w.baseline });
  assert.equal(light.ok, false);
  assert.equal(light.reasons.some((x) => x.includes(`${MSG} (light:${PLAN_J})`)), true);
});
