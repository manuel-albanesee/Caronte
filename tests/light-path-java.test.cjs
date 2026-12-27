'use strict';
// Percorso leggero e Maven: un solo modulo ammesso; pom.xml, wrapper e piu moduli vanno alla catena ICM.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT } = require('./helpers/light-lab.cjs');
const lp = require(path.join(ROOT, '.claude', 'routing', 'light-path.cjs'));
const runners = require(path.join(ROOT, '.claude', 'routing', 'runners.cjs'));
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'routing', 'policy.json'), 'utf8')).lightPath;

const MSG = 'Modifica a pom.xml o a più moduli Maven: serve la catena ICM';
const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'lpj-tools-'));
for (const t of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, t), '');
process.on('exit', () => fs.rmSync(tools, { recursive: true, force: true }));

const mvnTest = (file) => ({ runner: 'maven', file, because: 'copre' });
const pomTest = (file, selector) => ({ runner: 'maven', file, selector, because: 'copre' });
const ready = (files, tests, lightPath = policy) => lp.qualityReady({ files, tests }, lightPath, tools);
const count = (r) => r.motivi.filter((m) => m === MSG).length;

test('policy: maven e .java sono ammessi in coda', () => {
  assert.equal(policy.qualityRunners.at(-1), 'maven');
  assert.equal(policy.qualityExt.at(-1), '.java');
});

test('ammesso un .java di un solo modulo con test maven (radice e modulo b)', () => {
  assert.deepEqual(ready(['src/main/java/a/A.java'], [mvnTest('src/test/java/a/ATest.java')]), { ok: true, motivi: [] });
  assert.deepEqual(ready(['b/src/main/java/b/B.java', 'b/src/test/java/b/BTest.java'], [mvnTest('b/src/test/java/b/BTest.java')]), { ok: true, motivi: [] });
});

test('rifiutati pom.xml, b/pom.xml, .mvn, mvnw e mvnw.cmd con il messaggio esatto una volta sola', () => {
  const t = [mvnTest('src/test/java/a/ATest.java')];
  for (const extra of ['pom.xml', 'b/pom.xml', '.mvn/wrapper/maven-wrapper.properties', 'mvnw', 'mvnw.cmd']) {
    const r = ready(['src/main/java/a/A.java', extra], t);
    assert.equal(r.ok, false, extra);
    assert.equal(count(r), 1, extra);
    assert.equal(r.motivi[0], MSG, extra);
  }
  const pom = ready(['pom.xml'], t);
  assert.deepEqual(pom, { ok: false, motivi: [MSG] });
});

test('rifiutati due moduli, anche con un test di un altro modulo', () => {
  const t = [mvnTest('src/test/java/a/ATest.java')];
  const two = ready(['src/main/java/a/A.java', 'b/src/main/java/b/B.java'], t);
  assert.deepEqual(two, { ok: false, motivi: [MSG] });
  const viaTest = ready(['src/main/java/a/A.java'], [mvnTest('b/src/test/java/b/BTest.java')]);
  assert.equal(count(viaTest), 1);
});

test('il messaggio precede quello sull\'estensione', () => {
  const r = ready(['src/main/java/a/A.java', 'mvnw', 'x/y.rb'], [mvnTest('src/test/java/a/ATest.java')]);
  assert.equal(r.motivi[0], MSG);
  assert.ok(r.motivi.some((m) => /y\.rb: estensione \.rb senza ricevuta/.test(m)));
});

test('.java con runner node segue la regola esistente: ammesso se il runner è consentito, rifiutato altrimenti', () => {
  const node = [{ runner: 'node', file: 'tests/a.test.cjs', because: 'copre' }];
  assert.deepEqual(ready(['src/main/java/a/A.java'], node), { ok: true, motivi: [] });
  const noNode = { ...policy, qualityRunners: ['maven'] };
  assert.deepEqual(ready(['src/main/java/a/A.java'], node, noNode), { ok: false, motivi: ['test tests/a.test.cjs con runner node'] });
});

test('piano di soli documenti resta ammesso; piani node e pytest invariati', () => {
  assert.deepEqual(ready(['docs/x.md'], [mvnTest('src/test/java/a/ATest.java')]), { ok: true, motivi: [] });
  assert.deepEqual(ready(['src/a.js'], [{ runner: 'node', file: 'tests/a.test.cjs', because: 'copre' }]), { ok: true, motivi: [] });
  assert.deepEqual(ready(['src/a.py'], [{ runner: 'pytest', file: 'tests/test_a.py', because: 'copre' }]), { ok: true, motivi: [] });
});

test('forma vera del piano: pom.xml del modulo e selector, un solo modulo ammesso', () => {
  assert.deepEqual(ready(['src/main/java/a/A.java'], [pomTest('pom.xml', 'a.ATest')]), { ok: true, motivi: [] });
  assert.deepEqual(ready(['b/src/main/java/b/B.java'], [pomTest('b/pom.xml', 'BTest#t')]), { ok: true, motivi: [] });
});

test('forma vera: test di un modulo diverso dal codice rifiutato', () => {
  assert.deepEqual(ready(['src/main/java/a/A.java'], [pomTest('b/pom.xml', 'b.BTest')]), { ok: false, motivi: [MSG] });
  assert.deepEqual(ready(['b/src/main/java/b/B.java'], [pomTest('pom.xml', 'a.ATest')]), { ok: false, motivi: [MSG] });
});

test('forma vera: pom.xml tra i file rifiutato, anche se è anche il pom del test', () => {
  const t = [pomTest('pom.xml', 'a.ATest')];
  assert.deepEqual(ready(['pom.xml'], t), { ok: false, motivi: [MSG] });
  assert.equal(count(ready(['src/main/java/a/A.java', 'pom.xml'], t)), 1);
});

// Prova vera: mvn -v tramite il launcher del progetto.
function findMvn() {
  try { return runners.mavenLauncher(os.tmpdir()); } catch { return null; }
}
const LAUNCHER = findMvn();
const SKIP = LAUNCHER ? false : 'mvn assente';

test('prova vera: mvn -v risponde tramite mavenLauncher', { skip: SKIP }, () => {
  const r = spawnSync(LAUNCHER.command, [...LAUNCHER.prefix, '-v'], { encoding: 'utf8', cwd: os.tmpdir() });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Apache Maven/);
});

// ---- mavenMotivi: ogni ramo del guard iniziale e del conteggio dei moduli
test('mavenMotivi: nessun file Maven e nessun .java restituisce un piano pulito, un solo test pom basta a proseguire', () => {
  const docs = ready(['docs/x.md'], []);
  assert.deepEqual(docs, { ok: true, motivi: [] });
  // solo codice non Java con test pom.xml in un modulo: il ramo testPoms.length mantiene il controllo dei moduli
  const viaPom = ready(['src/a.js', 'b/src/main/java/b/B.java'], [pomTest('pom.xml', 'a.ATest')]);
  assert.deepEqual(viaPom, { ok: false, motivi: [MSG] });
  const pomOnly = ready(['src/a.js'], [pomTest('b/pom.xml', 'b.BTest')]);
  assert.deepEqual(pomOnly, { ok: true, motivi: [] });
  const viaTwoPoms = ready(['src/a.js'], [pomTest('a/pom.xml', 'A'), pomTest('b/pom.xml', 'B')]);
  assert.deepEqual(viaTwoPoms, { ok: false, motivi: [MSG] });
});

test('mavenMotivi: un wrapper senza .java e senza pom è rifiutato, un .js senza Maven passa', () => {
  const wrapper = ready(['src/a.js', 'mvnw'], [{ runner: 'node', file: 'tests/a.test.cjs', because: 'copre' }]);
  assert.equal(wrapper.ok, false);
  assert.equal(count(wrapper), 1);
  assert.deepEqual(ready(['src/a.js'], [{ runner: 'node', file: 'tests/a.test.cjs', because: 'copre' }]), { ok: true, motivi: [] });
});

// ---- requireIncluded tramite gate di un rimedio
const lab = require('./helpers/light-lab.cjs');

function remedyJava(files, tests) {
  const r = lab.repo();
  const x = lab.mkDebt(r, lab.mkPlan(r, { files: ['src/a.js', 'src/b.js'] }));
  const plan = lab.mkPlan(r, { files, tests });
  return { r, x, plan, gate: () => lab.G(r, plan, { meta: lab.RM(x) }) };
}
const extraTest = { runner: 'node', file: 'tests/n1.test.cjs', because: 'copre il modulo' };

test('requireIncluded: rimedio che include file e test del debito è ammesso', () => {
  const { gate } = remedyJava(['src/a.js', 'src/b.js'], [lab.NODE_TEST]);
  assert.deepEqual(gate(), { ok: true, mode: 'remedy-light' });
});

test('requireIncluded: file del debito mancante, test inclusi', () => {
  const { x, plan, gate } = remedyJava(['src/a.js'], [lab.NODE_TEST]);
  lab.denied(gate, 'RIMEDIO: ' + plan.id + ' deve includere tra i file src/b.js e tra i test nessuno.');
  assert.ok(x);
});

test('requireIncluded: test del debito mancante, file inclusi', () => {
  const { plan, gate } = remedyJava(['src/a.js', 'src/b.js'], [extraTest]);
  lab.denied(gate, 'RIMEDIO: ' + plan.id + ' deve includere tra i file nessuno e tra i test tests/a.test.cjs.');
});

test('requireIncluded: file e test mancanti insieme, elencati con virgola', () => {
  const r = lab.repo();
  const plan0 = lab.mkPlan(r, { files: ['src/a.js', 'src/b.js'], tests: [lab.NODE_TEST, { ...extraTest, file: 'tests/n2.test.cjs' }] });
  const x = lab.mkDebt(r, plan0);
  const plan = lab.mkPlan(r, { files: ['src/c.js'], tests: [extraTest] });
  lab.denied(() => lab.G(r, plan, { meta: lab.RM(x) }), 'RIMEDIO: ' + plan.id + ' deve includere tra i file src/a.js, src/b.js e tra i test tests/a.test.cjs, tests/n2.test.cjs.');
});

test('receiptTests: debito con runner sconosciuto non impone test', () => {
  const plan = (r) => lab.mkPlan(r, { files: ['src/a.js'], tests: [extraTest] });
  const unknown = lab.repo();
  const y = lab.mkDebt(unknown, lab.mkPlan(unknown, { files: ['src/a.js'] }));
  const saved = lab.getState(unknown, y, 'plan.json');
  lab.setState(unknown, y, 'plan.json', { ...saved, tests: [{ runner: 'sconosciuto', file: 'tests/zz.test.cjs', because: 'x' }] });
  assert.equal(lab.G(unknown, plan(unknown), { meta: lab.RM(y) }).mode, 'remedy-light');
});

test('ownTestFile: test maven con pom.xml e selector inesistente ricade sul file del piano', () => {
  const r = lab.repo();
  const x = lab.mkDebt(r, lab.mkPlan(r, { files: ['src/a.js'] }));
  const pom = { runner: 'maven', file: 'pom.xml', selector: 'no.Such', because: 'copre' };
  const plan = lab.mkPlan(r, { files: ['src/a.js'], tests: [pom] });
  lab.denied(() => lab.G(r, plan, { meta: lab.RM(x) }), 'RIMEDIO: ' + plan.id + ' deve includere tra i file nessuno e tra i test tests/a.test.cjs.');
});
