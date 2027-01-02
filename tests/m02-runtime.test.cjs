'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { ROOT, repo, put, delivery, g } = require('./helpers/light-lab.cjs');
const { protectedHost } = require('./helpers/protected-host.cjs');
const icm = require('../.claude/routing/icm.cjs');
const state = require('../.claude/routing/state.cjs');
const planner = require('../.claude/routing/formal/planner.cjs');
const { loadPolicy } = require('../.claude/routing/formal/config.cjs');
const profile = 'implementazione-sonnet';
test('B attende il rilascio effettivo di A e C non riceve precedenze', t => {
  protectedHost(t);
  const r = repo();
  fs.cpSync(path.join(ROOT, '.claude/agents'), path.join(r.root, '.claude/agents'), { recursive: true });
  fs.mkdirSync(path.join(r.root, '.claude/routing'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, '.claude/routing/policy.json'), path.join(r.root, '.claude/routing/policy.json'));
  put(r.root, 'contract.md', 'contratto');
  put(r.root, 'immutable.txt', 'input della consegna');
  const stages = ['a', 'b', 'c'].map(id => ({ id, contract: 'contract.md', inputs: [], outputs: ['src/' + id + '.js', ...(id === 'a' ? ['tests/a.test.cjs'] : [])], dependsOn: id === 'b' ? ['a'] : [], class: 'sviluppo', verify: { command: 'node', args: ['-e', 'process.exit(0)'] } }));
  put(r.root, '.icm/run/run.json', JSON.stringify({ version: 1, runId: 'run', requireSchedule: true, formalPlan: 'plan.json', stages }));
  put(r.root, 'plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: stages.map((s, i) => ({ taskId: s.id, stage: s.id, dependsOn: s.dependsOn, duration: 1, worktreeId: i === 2 ? 'other' : 'main', access: 'write', allowedProfiles: [profile] })) }));
  const run = icm.loadRun(r.root, '.icm/run/run.json');
  const diagnostic = stdout => planner.consultPlan(run, 'a', { filePath: icm.filePath, passed: () => true, policy: loadPolicy({ root: r.root }), z3: { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout }) });
  assert.equal(diagnostic('sat\n((s0 0) (p0 0) (s1 1) (p1 0) (s2 0) (p2 0))\n').code, 'FV_PLAN_SAT');
  assert.equal(diagnostic('unsat\n(c0)\n').code, 'FV_PLAN_UNSAT');
  assert.equal(fs.existsSync(path.join(run.stateDir, 'schedule-active.json')), false);
  assert.equal(icm.consult(run, 'a', { requireAuthority: true }).code, 'FV_SCHEDULE_AUTHORITY_UNAVAILABLE');
  const solution = planner.gateCheck(run, 'a', { filePath: icm.filePath, passed: () => true, policy: loadPolicy({ root: r.root }), z3: { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout: 'sat\n((s0 0) (p0 0) (s1 1) (p1 0) (s2 0) (p2 0))\n' }) }).schedule;
  assert.ok(solution);
  const activeFile = path.join(run.stateDir, 'schedule-active.json');
  const snapshot = fs.readFileSync(activeFile, 'utf8');
  assert.equal(icm.consult(run, 'a', { requireAuthority: true }).outcome, 'ready');
  assert.equal(icm.consult(run, 'c', { requireAuthority: true }).slot.profile, profile);
  assert.equal(icm.consult(run, 'b', { requireAuthority: true }).code, 'FV_DISPATCH_WAIT');
  for (let i = 0; i < 10; i++) assert.equal(icm.consult(run, 'b', { requireAuthority: true }).outcome, 'waiting');
  assert.equal(fs.readFileSync(activeFile, 'utf8'), snapshot);
  assert.equal(icm.gate(run, 'a').id, 'a');
  const sentinel = path.join(r.root, 'filter-sentinel');
  put(r.root, '.gitattributes', 'src/a.js filter=probe\n');
  g(r.root, ['config', 'filter.probe.clean', `printf executed > '${sentinel}'; printf constant`]);
  const plan = id => delivery.plan(r.root, { profile, files: ['src/' + id + '.js', ...(id === 'a' ? ['tests/a.test.cjs'] : [])], inputs: ['immutable.txt'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  const event = id => ({ session_id: 's', tool_use_id: id, tool_input: { subagent_type: profile, prompt: 'fixture' } });
  const a = plan('a'), b = plan('b'), c = plan('c');
  const writableTest = delivery.plan(r.root, { profile, files: ['src/a.js', 'tests/a.test.cjs'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test modificabile' }] });
  const writableSpec = JSON.parse(fs.readFileSync(path.join(state.stateDir(r.root), writableTest.id, 'plan.json')));
  assert.equal(writableSpec.admissionInputVersion, 2);
  assert.equal(writableSpec.admissionInputs.includes('tests/a.test.cjs'), false);
  const explicitWritableTest = delivery.plan(r.root, { profile, files: ['src/a.js', 'tests/a.test.cjs'], inputs: ['tests/a.test.cjs'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'input esplicito' }] });
  const explicitSpec = JSON.parse(fs.readFileSync(path.join(state.stateDir(r.root), explicitWritableTest.id, 'plan.json')));
  assert.equal(explicitSpec.admissionInputs.includes('tests/a.test.cjs'), true);
  assert.throws(() => delivery.buildHostAdmission(r.root, explicitWritableTest.id, event('a'), '.icm/run/run.json', 'a'), { code: 'FV_ADMISSION_AMBIGUOUS_INPUT' });
  const ambiguousPlan = delivery.plan(r.root, { profile, files: ['src/a.js'], inputs: ['src/a.js'], tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'test della modifica' }] });
  assert.throws(() => delivery.buildHostAdmission(r.root, ambiguousPlan.id, event('a'), '.icm/run/run.json', 'a'), { code: 'FV_ADMISSION_AMBIGUOUS_INPUT' });
  const planFile = path.join(state.stateDir(r.root), a.id, 'plan.json');
  assert.equal(fs.existsSync(sentinel), false);
  const savedPlan = fs.readFileSync(planFile, 'utf8'), oldPlan = JSON.parse(savedPlan);
  const legacy = { ...oldPlan }; delete legacy.baselineVersion;
  fs.writeFileSync(planFile, JSON.stringify(legacy));
  assert.throws(() => delivery.prepareAdmissionSnapshot(r.root, a.id, '.icm/run/run.json', 'a', 'f'.repeat(64)), { code: 'FV_ADMISSION_INPUT_CONTRACT' });
  assert.throws(() => delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a'), { code: 'FV_ADMISSION_INPUT_CONTRACT' });
  delete oldPlan.admissionInputVersion; delete oldPlan.admissionInputs;
  fs.writeFileSync(planFile, JSON.stringify(oldPlan));
  assert.throws(() => delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a'), { code: 'FV_ADMISSION_INPUT_CONTRACT' });
  fs.writeFileSync(planFile, savedPlan);
  const built = delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a');
  // Snapshot locale: il broker resta obbligatorio per l'ammissione reale.
  const admissionSnapshot = delivery.prepareAdmissionSnapshot(r.root, a.id, '.icm/run/run.json', 'a', 'f'.repeat(64));
  assert.equal(admissionSnapshot.baseline, JSON.parse(savedPlan).baseline);
  assert.doesNotThrow(() => delivery.checkAdmissionSnapshot(admissionSnapshot));
  // The verifier must work even when Git genuinely cannot write its object
  // database. New content is essential: existing objects can hide the bug.
  if (process.platform !== 'win32' && process.geteuid?.() !== 0) {
    const objects = path.join(r.root, '.git/objects'), dirs = [];
    const protect = dir => {
      dirs.push([dir, fs.statSync(dir).mode & 0o777]);
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }))
        if (entry.isDirectory()) protect(path.join(dir, entry.name));
      fs.chmodSync(dir, 0o555);
    };
    const index = path.join(r.root, '.git/index');
    const indexBefore = fs.existsSync(index) ? fs.readFileSync(index) : null;
    const target = path.join(r.root, 'tests/a.test.cjs'), original = fs.readFileSync(target);
    try {
      protect(objects);
      const denied = require('node:child_process').spawnSync('git', ['hash-object', '-w', '--stdin'],
        { cwd: r.root, input: 'fresh object for read-only permission test ' + require('node:crypto').randomUUID(), encoding: 'utf8' });
      assert.notEqual(denied.status, 0, 'object database must actually reject writes');
      assert.deepEqual(delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a'), built);
      fs.writeFileSync(target, 'fresh adversarial output ' + require('node:crypto').randomUUID());
      assert.throws(() => delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a'), /Baseline superata/);
      assert.throws(() => delivery.checkAdmissionSnapshot(admissionSnapshot), { code: 'FV_ADMISSION_STALE' });
      assert.equal(fs.existsSync(sentinel), false);
      assert.deepEqual(fs.existsSync(index) ? fs.readFileSync(index) : null, indexBefore);
    } finally {
      fs.writeFileSync(target, original);
      for (const [dir, mode] of dirs) fs.chmodSync(dir, mode);
    }
  }
  put(r.root, 'contract.md', 'mutazione dopo preparazione');
  assert.throws(() => delivery.checkAdmissionSnapshot(admissionSnapshot), { code: 'FV_ADMISSION_STALE' });
  const changedSnapshot = delivery.prepareAdmissionSnapshot(r.root, a.id, '.icm/run/run.json', 'a', 'f'.repeat(64));
  assert.notDeepEqual(changedSnapshot.inputs, admissionSnapshot.inputs);
  put(r.root, 'contract.md', 'contratto');
  assert.doesNotThrow(() => delivery.checkAdmissionSnapshot(admissionSnapshot));
  const manifestFile = path.join(r.root, '.icm/run/run.json');
  const originalManifest = fs.readFileSync(manifestFile, 'utf8');
  const ambiguous = JSON.parse(originalManifest);
  ambiguous.stages[0].inputs.push('src/a.js');
  fs.writeFileSync(manifestFile, JSON.stringify(ambiguous));
  assert.throws(() => delivery.prepareAdmissionSnapshot(r.root, a.id, '.icm/run/run.json', 'a', 'f'.repeat(64)), { code: 'FV_ADMISSION_AMBIGUOUS_INPUT' });
  fs.writeFileSync(manifestFile, originalManifest);
  const admission = require('../.claude/routing/formal/admission.cjs');
  assert.equal(admission.validateAdmission(built).ok, true);
  assert.equal(built.runId, 'run');
  assert.equal(built.reviewId, a.id);
  assert.equal(built.solutionDigest, solution.digest);
  const identity = { session: 's', requestId: 'a', profile,
    requestDigest: require('../.claude/routing/formal/config.cjs').digestOf({ id: a.id, session: 's', profile, prompt: 'fixture' }) };
  assert.deepEqual(delivery.buildAdmissionFromIdentity(r.root, a.id, identity, '.icm/run/run.json', 'a'), built);
  const testOutput = path.join(r.root, 'tests/a.test.cjs'), oldTestOutput = fs.readFileSync(testOutput);
  for (const edit of ['red', 'green']) {
    fs.writeFileSync(testOutput, edit);
    assert.deepEqual(delivery.buildAdmissionFromIdentity(r.root, a.id, identity, '.icm/run/run.json', 'a'), built);
    assert.throws(() => delivery.checkAdmissionSnapshot(admissionSnapshot), { code: 'FV_ADMISSION_STALE' });
  }
  fs.writeFileSync(testOutput, oldTestOutput);
  put(r.root, 'immutable.txt', 'input mutato');
  assert.notEqual(delivery.buildAdmissionFromIdentity(r.root, a.id, identity, '.icm/run/run.json', 'a').inputDigest, built.inputDigest);
  put(r.root, 'immutable.txt', 'input della consegna');
  const output = path.join(r.root, 'src/a.js');
  const oldOutput = fs.existsSync(output) ? fs.readFileSync(output) : null;
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, 'modifica legittima');
  assert.deepEqual(delivery.buildAdmissionFromIdentity(r.root, a.id, identity, '.icm/run/run.json', 'a'), built);
  fs.writeFileSync(output, 'seconda modifica legittima');
  assert.deepEqual(delivery.buildAdmissionFromIdentity(r.root, a.id, identity, '.icm/run/run.json', 'a'), built);
  assert.throws(() => delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a'), /Baseline superata/);
  assert.equal(fs.existsSync(sentinel), false);
  if (oldOutput === null) fs.rmSync(output); else fs.writeFileSync(output, oldOutput);
  const changedRequest = delivery.buildHostAdmission(r.root, a.id, { ...event('a'), session_id: 'other' }, '.icm/run/run.json', 'a');
  assert.equal(admission.matchesAdmission(built, changedRequest), false);
  assert.equal(admission.matchesAdmission(built, { ...built, runId: 'other-run' }), false);
  for (const key of Object.keys(built).filter(key => key !== 'schemaVersion')) {
    let value = 'other';
    if (key.endsWith('Digest')) value = built[key] === 'f'.repeat(64) ? 'e'.repeat(64) : 'f'.repeat(64);
    const altered = { ...built, [key]: value };
    assert.equal(admission.matchesAdmission(altered, built), false, key);
  }
  put(r.root, '.icm/run/other.json', JSON.stringify({ version: 1, runId: 'other', requireSchedule: true, formalPlan: 'plan.json', stages }));
  const otherRun = icm.loadRun(r.root, '.icm/run/other.json');
  const otherSolution = planner.gateCheck(otherRun, 'a', { filePath: icm.filePath, passed: () => true, policy: loadPolicy({ root: r.root }), z3: { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout: 'sat\n((s0 0) (p0 0) (s1 1) (p1 0) (s2 0) (p2 0))\n' }) });
  assert.ok(otherSolution.schedule);
  const observedOther = delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/other.json', 'a');
  assert.equal(admission.matchesAdmission(built, observedOther), false);
  put(r.root, 'contract.md', 'contratto cambiato');
  const changedInput = delivery.buildHostAdmission(r.root, a.id, event('a'), '.icm/run/run.json', 'a');
  assert.notEqual(changedInput.inputDigest, built.inputDigest);
  put(r.root, 'contract.md', 'contratto');
  const auth = (p, id) => delivery.authorize(r.root, p.id, event(id), () => ({}), { run, stage: stages.find(s => s.id === id), solution });
  assert.throws(() => auth(a, 'a'), { code: 'FV_ADMISSION_BROKER_UNAVAILABLE' });
  assert.equal(state.readGrant(state.stateDir(r.root)), null);
  // Barriera simulata: il broker è mockato, ma il controllo e lo stato sono reali.
  const barrier = t.mock.method(admission, 'requireGrantReady', () => put(r.root, 'contract.md', 'mutato alla barriera'));
  assert.throws(() => auth(a, 'a'), { code: 'FV_ADMISSION_STALE' });
  assert.equal(state.readGrant(state.stateDir(r.root)), null);
  barrier.mock.restore();
  put(r.root, 'contract.md', 'contratto');
  const policyFile = path.join(r.root, '.claude/routing/policy.json');
  const originalPolicy = fs.readFileSync(policyFile, 'utf8');
  const policyBarrier = t.mock.method(admission, 'requireGrantReady', () => fs.writeFileSync(policyFile, '{invalid'));
  assert.throws(() => auth(a, 'a'));
  assert.equal(state.readGrant(state.stateDir(r.root)), null);
  policyBarrier.mock.restore();
  fs.writeFileSync(policyFile, originalPolicy);
  // Il resto isola le precedenze M02 dalla guardia M03.
  t.mock.method(admission, 'requireGrantReady', () => {});
  assert.throws(() => auth(b, 'b'), { code: 'FV_DISPATCH_WAIT' });
  auth(a, 'a');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  assert.throws(() => auth(b, 'b'), { code: 'FV_DISPATCH_WAIT' });
  assert.throws(() => auth(c, 'c'), { code: 'FV_DISPATCH_WORKTREE' });
  const graph = require('../.claude/routing/formal/dispatch.cjs').dispatchGraph(JSON.parse(fs.readFileSync(path.join(run.stateDir, 'schedule-active.json'))).input);
  assert.deepEqual(graph.resource.c, []);
  state.release(state.stateDir(r.root), a.id);
  assert.throws(() => auth(a, 'a'), /Task dispatch già delegato/);
  assert.throws(() => auth(b, 'b'), { code: 'FV_DISPATCH_WAIT' });
  t.mock.method(planner, 'gateCheck', () => null); // Produce una ricevuta ICM reale senza un solver esterno.
  assert.equal(icm.check(run, 'a').status, 'pass');
  assert.equal(icm.valid(run, 'a').ok, true);
  auth(b, 'b'); state.release(state.stateDir(r.root), b.id);
  assert.throws(() => auth(c, 'c'), { code: 'FV_DISPATCH_WORKTREE' });
});
