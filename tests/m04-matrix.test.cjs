'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { compose } = require('../.claude/routing/formal/contracts.cjs');
const { resolvePolicy } = require('../.claude/routing/formal/config.cjs');
const { assertEffect } = require('../.claude/routing/formal/effects.cjs');
const src = value => ({ ok: true, value });
test('matrice composizione e guardia effetti: nessun diniego storico viene aggirato', () => {
  for (const mode of ['off', 'observe', 'enforce']) for (const budgetMode of ['report', 'reserve']) {
    const policy = resolvePolicy(src({ schemaVersion: 1, mode, budgetMode }), null);
    for (const formal of ['allow', 'deny']) assert.equal(compose('deny', formal, mode).final, 'deny');
    assert.equal(compose('allow', 'deny', mode).final, mode === 'enforce' ? 'deny' : 'allow');
    assert.throws(() => assertEffect(policy, { file: '/z3' }, 'host.apply'), { code: 'FV_WRITE_POLICY' });
  }
});
test('policy locale non allenta la policy host; assenza e JSON guasto negano scrittura', () => {
  const policy = resolvePolicy(src({ schemaVersion: 1, mode: 'enforce', budgetMode: 'reserve' }), src({ schemaVersion: 1, mode: 'off', budgetMode: 'report' }));
  assert.equal(policy.effective.mode, 'enforce'); assert.equal(policy.effective.budgetMode, 'reserve');
  for (const host of [null, { ok: false, code: 'FV_CONFIG_PARSE' }]) {
    const result = resolvePolicy(host, null);
    assert.equal(result.canWrite, false);
    assert.throws(() => assertEffect(result, { file: '/z3' }, 'host.apply'), { code: 'FV_WRITE_POLICY' });
  }
});
test('la lettura ICM usa solo profili dichiarati, anche dopo cambio piano', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { assertTaskAccess } = require('../.claude/routing/formal/planner.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm04-read-'));
  try {
    const run = { root: dir, data: { formalPlan: 'plan.json', stages: [{ id: 's', dependsOn: [] }] } };
    const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 't', stage: 's', dependsOn: [], duration: 1, access: 'read', worktreeId: 'main', allowedProfiles: ['reader'] }] };
    const save = () => fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan));
    const filePath = (root, file) => path.join(root, file); save();
    assert.doesNotThrow(() => assertTaskAccess(run, 's', 'reader', false, filePath));
    assert.throws(() => assertTaskAccess(run, 's', 'writer', false, filePath), { code: 'FV_PROFILE_DENIED' });
    assert.throws(() => assertTaskAccess(run, 's', 'reader', true, filePath), { code: 'FV_PLAN_READ_ONLY' });
    plan.tasks[0].allowedProfiles = ['other']; save();
    assert.throws(() => assertTaskAccess(run, 's', 'reader', false, filePath), { code: 'FV_PROFILE_DENIED' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('la policy modificata tra valutazione e ammissione viene respinta', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const routing = require('../.claude/routing/policy.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm04-policy-'));
  try {
    const dest = path.join(dir, '.claude', 'routing'); fs.mkdirSync(dest, { recursive: true });
    const file = path.join(dest, 'policy.json'), data = { version: 1, mode: 'balanced', classes: { read: { maxModel: 'sonnet' } } };
    fs.writeFileSync(file, JSON.stringify(data)); const observed = routing.load(dir, {});
    assert.doesNotThrow(() => routing.assertPolicyStable(observed, dir, {}));
    data.mode = 'strict'; fs.writeFileSync(file, JSON.stringify(data));
    assert.throws(() => routing.assertPolicyStable(observed, dir, {}), { code: 'FV_POLICY_CHANGED' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
