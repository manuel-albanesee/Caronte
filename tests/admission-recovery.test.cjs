'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const B = require('../.claude/routing/formal/budget.cjs');
const S = require('../.claude/routing/state.cjs');
const fixture = path.join(__dirname, 'fixtures/admission-recovery-child.cjs');
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'admission-recovery-'));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function run(root, mode, revision = 1) {
  const p = spawnSync(process.execPath, [fixture, root, mode, String(revision)], { encoding: 'utf8', timeout: 15000 });
  assert.equal(p.signal, null); return p;
}
function evidence(root, expectedGrant) {
  const ledger = B.read(root, 'session');
  assert.equal(ledger.reserved, 100);
  assert.equal(ledger.records.aperte + ledger.records.incerte, 1);
  assert.equal(ledger.records.annullate, 0);
  const dir = S.stateDir(root), grant = S.readGrant(dir);
  assert.equal(Boolean(grant), expectedGrant);
  const journal = path.join(dir, 'journal.jsonl');
  const records = fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8').trim().split('\n').map(JSON.parse) : [];
  assert.ok(records.filter(r => r.kind === 'authorize' && r.outcome === 'committed').length <= 1);
  return grant;
}
test('process exits after reservation; three retries reuse the same grant and quota', t => {
  const root = setup(t);
  assert.equal(run(root, 'after-reservation').status, 71);
  evidence(root, false);
  for (let i = 0; i < 3; i++) {
    const p = run(root, 'retry'); assert.equal(p.status, 0); assert.deepEqual(JSON.parse(p.stdout), { result: 'ok', generation: '1' });
    assert.equal(evidence(root, true).generation, '1');
  }
  assert.equal(JSON.parse(run(root, 'retry', 2).stdout).result, 'denied');
  evidence(root, true);
});
test('process exits after grant commit and before binding; retries fail closed and retain quota', t => {
  const root = setup(t);
  assert.equal(run(root, 'after-grant').status, 72);
  assert.equal(evidence(root, true).generation, '1');
  for (let i = 0; i < 3; i++) {
    const p = run(root, 'retry'); assert.equal(p.status, 0); assert.equal(JSON.parse(p.stdout).result, 'denied');
    assert.equal(evidence(root, true).generation, '1');
    assert.equal(JSON.parse(run(root, 'retry', 2).stdout).result, 'denied');
    evidence(root, true);
  }
});

test('reconciliation after a crashed reservation keeps quota uncertain on disk', t => {
  const root = setup(t);
  assert.equal(run(root, 'after-reservation').status, 71);
  evidence(root, false);
  const config = { mode: 'enforce', budgetMode: 'reserve', budgetLimitTokens: 100, budgetSlots: 1, lockWaitMs: 10000 };
  B.observe(root, 'session', ledger => B.reconcile(ledger, { openIds: [], before: Date.now() + 1000 }), config);
  assert.equal(B.read(root, 'session').records.incerte, 1);
  for (let i = 0; i < 3; i++) {
    assert.equal(JSON.parse(run(root, 'retry').stdout).result, 'denied');
    const ledger = B.read(root, 'session');
    assert.equal(ledger.reserved, 100);
    assert.equal(ledger.records.incerte, 1);
    assert.equal(ledger.records.annullate, 0);
  }
  evidence(root, false);
});

test('certified grant persists a strict schedule binding and rejects tampering', t => {
  const root = setup(t);
  assert.equal(JSON.parse(run(root, 'retry').stdout).result, 'ok');
  const grant = evidence(root, true);
  assert.deepEqual(grant.scheduleBinding, { runId: 'run', taskId: 's', revision: 1, solutionDigest: 'a'.repeat(64) });
  const { validateGrant } = require('../.claude/routing/formal/contracts.cjs');
  assert.equal(validateGrant(grant).ok, true);
  for (const binding of [ { ...grant.scheduleBinding, revision: -1 }, { ...grant.scheduleBinding, extra: true },
    { ...grant.scheduleBinding, solutionDigest: 'b'.repeat(64) }, { ...grant.scheduleBinding, runId: 'other' } ]) {
    assert.equal(validateGrant({ ...grant, scheduleBinding: binding }).ok, false);
  }
  assert.equal(validateGrant({ ...grant, schemaVersion: 2 }).ok, false);
  const { scheduleBinding, ...legacy } = grant;
  assert.equal(validateGrant(legacy).ok, true);
  assert.equal(JSON.parse(run(root, 'retry', 2).stdout).result, 'denied');
  assert.deepEqual(S.readGrant(S.stateDir(root)).scheduleBinding, scheduleBinding);
});
