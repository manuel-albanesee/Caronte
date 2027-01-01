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

test('budget reale su ledger temporaneo: reserve nega, report segnala, indipendentemente dal solver', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const budget = require('../.claude/routing/formal/budget.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm04-budget-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const init = require('node:child_process').spawnSync('git', ['init', '-q', dir]);
  assert.equal(init.status, 0);
  for (const mode of ['off', 'observe', 'enforce']) for (const budgetMode of ['report', 'reserve']) {
    const config = { mode, budgetMode, budgetLimitTokens: 10000, budgetSlots: 1, lockWaitMs: 1000 };
    const request = n => ({ session: `${mode}-${budgetMode}`, requestId: String(n), requestDigest: `request-${n}`, kind: 'delega' });
    let denial = null, warning = false;
    for (let n = 0; n < 20; n++) {
      try { warning ||= Boolean(budget.admit(dir, request(n), config).warning); }
      catch (error) { denial = error.code; break; }
    }
    if (budgetMode === 'reserve') assert.equal(denial, 'BUDGET_DENIED');
    else { assert.equal(denial, null); assert.equal(warning, true); }
  }
});

test('guardia M00S indipendente su policy protette v2: off e observe vietano effetti', () => {
  const { installPolicy } = require('../.claude/routing/formal/config.cjs');
  for (const mode of ['off', 'observe', 'enforce']) for (const budgetMode of ['report', 'reserve']) {
    const policy = resolvePolicy(src({ ...installPolicy(), mode, budgetMode }), null);
    assert.equal(policy.canWrite, mode === 'enforce');
    for (const effect of ['Write', 'Bash', 'host.apply']) {
      if (mode === 'enforce') assert.doesNotThrow(() => assertEffect(policy, { file: '/mock/z3' }, effect));
      else assert.throws(() => assertEffect(policy, { file: '/mock/z3' }, effect), { code: 'FV_WRITE_POLICY' });
    }
  }
});

test('rilettura da disco: policy host assente, corrotta, cambiata o rimossa', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { loadPolicy, installPolicy } = require('../.claude/routing/formal/config.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm04-files-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'project'), hostPath = path.join(dir, 'host.json'); fs.mkdirSync(root);
  const read = () => loadPolicy({ root, hostPath });
  assert.equal(read().hostStatus, 'missing'); assert.equal(read().canWrite, false);
  fs.writeFileSync(hostPath, '{'); assert.equal(read().hostStatus, 'invalid'); assert.equal(read().canWrite, false);
  fs.writeFileSync(hostPath, JSON.stringify(installPolicy())); const before = read(); assert.equal(before.canWrite, true);
  fs.writeFileSync(hostPath, JSON.stringify({ ...installPolicy(), mode: 'observe' }));
  const changed = read(); assert.notEqual(changed.digest, before.digest); assert.equal(changed.canWrite, false);
  fs.rmSync(hostPath); assert.equal(read().canWrite, false);
});
