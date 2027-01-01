'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/formal-lab.cjs');
const routing = require('../.claude/routing/policy.cjs');
const { constrainProfiles, derivePlan } = require('../.claude/routing/formal/plan.cjs');
const { gateCheck, inspect, assertWriteAccess } = require('../.claude/routing/formal/planner.cjs');
const { filePath } = require('../.claude/routing/icm.cjs');
const { FIELDS } = require('../.claude/routing/formal/config.cjs');
const config = Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.fallback]));
function fixture(t) {
  const root = tempDir(t), dir = path.join(root, '.claude', 'routing');
  fs.mkdirSync(dir, { recursive: true });
  const policy = { version: 1, inheritedModel: 'sonnet', classes: { build: { maxModel: 'sonnet' } }, builtinModels: { a: 'sonnet', b: 'opus' } };
  fs.writeFileSync(path.join(dir, 'policy.json'), JSON.stringify(policy));
  const stage = { id: 'one', dependsOn: [], class: 'build', profile: 'a' };
  const data = { runId: 'run', stages: [stage], formalPlan: 'plan.json' };
  const task = { taskId: 'task', stage: 'one', dependsOn: [], duration: 1, worktreeId: 'main', access: 'read', allowedProfiles: ['a', 'b'] };
  const plan = { schemaVersion: 1, planId: 'p', tasks: [task] };
  fs.writeFileSync(path.join(root, 'plan.json'), JSON.stringify(plan));
  const run = { root, data, stateDir: path.join(root, 'state') };
  return { root, run, stage, plan, policy };
}
const z3 = { file: '/fake/z3', version: 'test', sha256: 'a'.repeat(64) };
const spawn = () => ({ status: 0, stdout: 'sat\n((s0 0) (p0 0))\n' });
test('profilo esplicito, catalogo e vincolo di classe sono intersecati prima del solve', t => {
  const { root, run, stage, plan } = fixture(t), policy = routing.load(root);
  assert.ok(routing.stageProfiles(root, policy, stage).includes('a'));
  assert.ok(!routing.stageProfiles(root, policy, stage).includes('b'));
  const result = constrainProfiles(plan, run.data, { one: routing.stageProfiles(root, policy, stage) });
  assert.deepEqual(result.plan.tasks[0].allowedProfiles, ['a']);
  const verdict = gateCheck(run, 'one', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3, spawn });
  assert.equal(verdict.code, 'FV_PLAN_SAT');
  const stored = JSON.parse(fs.readFileSync(path.join(run.stateDir, 'plan-result.json')));
  assert.equal(stored.witness.task.profile, 'a');
  assert.match(stored.catalogVersion, /^[a-f0-9]{64}$/);
  fs.writeFileSync(path.join(root, 'run.json'), JSON.stringify(run.data));
  const inspected = inspect(root, 'run.json', { policy: { effective: config }, z3, spawn });
  assert.equal(inspected.witness.task.profile, 'a');
  assert.equal(inspected.catalogVersion, stored.catalogVersion);
});
test('una lista vuota non inventa un profilo e identifica la fase', t => {
  const { root, run, plan } = fixture(t);
  assert.deepEqual(constrainProfiles(plan, run.data, { one: [] }), { ok: false, code: 'FV_PROFILE_EMPTY', stageId: 'one', taskId: 'task' });
  plan.tasks[0].allowedProfiles = ['b'];
  fs.writeFileSync(path.join(root, 'plan.json'), JSON.stringify(plan));
  assert.throws(() => gateCheck(run, 'one', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3, spawn: () => assert.fail('solver') }), { code: 'FV_PROFILE_EMPTY' });
  assert.deepEqual(derivePlan({ runId: 'r', stages: [{ id: 'one', dependsOn: [] }] }).tasks[0].allowedProfiles, []);
});
test('un task read non può diventare write nella richiesta di consegna', t => {
  const { root, run, stage } = fixture(t);
  assert.throws(() => assertWriteAccess(run, 'one', filePath), { code: 'FV_PLAN_READ_ONLY' });
  for (const constraints of [{ CAPABILITY: 'write', ROUTING: 'build' }, { REVIEW_ID: 'delivery', ROUTING: 'build' }]) {
    const ctx = { constraints, meta: { ICM_RUN: 'run.json', ICM_STAGE: 'one' }, stage, run, fsrAgents: [] };
    assert.throws(() => routing.checkRouting(routing.load(root), root, { tool_input: { subagent_type: 'a' } }, ctx), { code: 'FV_PLAN_READ_ONLY' });
  }
});

test('una fase senza classe è negata anche quando impone un profilo', t => {
  const { root, run, stage } = fixture(t);
  delete stage.class;
  const ctx = { constraints: { CAPABILITY: 'write', ROUTING: 'build' }, meta: { ICM_RUN: 'run.json', ICM_STAGE: 'one' }, stage, run, fsrAgents: [] };
  assert.throws(() => routing.checkRouting(routing.load(root), root, { tool_input: { subagent_type: 'a' } }, ctx), { code: 'FV_PROFILE_CLASS_REQUIRED' });
  const opts = { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3, spawn: () => assert.fail('solver') };
  assert.throws(() => gateCheck(run, 'one', opts), { code: 'FV_PROFILE_CLASS_REQUIRED', message: /fase one/ });
  fs.writeFileSync(path.join(root, 'run.json'), JSON.stringify(run.data));
  assert.deepEqual(inspect(root, 'run.json', { policy: { effective: config }, z3, spawn: opts.spawn }), { code: 'FV_PROFILE_CLASS_REQUIRED', stageId: 'one' });
});
test('il profilo imposto oltre il tetto della classe non è autorizzato', t => {
  const { root, run, stage, plan } = fixture(t);
  stage.profile = 'b';
  plan.tasks[0].allowedProfiles = ['a', 'b'];
  fs.writeFileSync(path.join(root, 'plan.json'), JSON.stringify(plan));
  assert.throws(() => gateCheck(run, 'one', { filePath, passed: () => true, policy: { effective: { ...config, mode: 'enforce' } }, z3, spawn: () => assert.fail('solver') }), { code: 'FV_PROFILE_EMPTY', message: /fase one/ });
});
