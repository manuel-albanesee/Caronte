'use strict';
// Temporary repositories and policies; never user configuration.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process'), { createHash } = require('node:crypto');
const rollback = require('../rollback.cjs'), budget = require('../.claude/routing/formal/budget.cjs');
const sha = data => createHash('sha256').update(data).digest('hex');
const config = { mode: 'enforce', budgetMode: 'reserve', budgetLimitTokens: 100, budgetSlots: 1, lockWaitMs: 1000 };
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm0803-lab-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const backup = path.join(root, '.claude-routing-backups', 'old');
  fs.mkdirSync(backup, { recursive: true });
  fs.writeFileSync(path.join(backup, 'kit.txt'), 'old');
  fs.writeFileSync(path.join(root, 'kit.txt'), 'new');
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify({ version: 2, entries: [{ path: 'kit.txt', existed: true, installed: sha('new') }] }));
  return root;
}
test('rollback refuses unknown reservation and leaves kit and ledger unchanged', t => {
  const root = setup(t), request = { session: 's', requestId: 'id', requestDigest: 'body', decisionDigest: 'decision', kind: 'delega' };
  assert.throws(() => budget.guarded(root, request, () => { throw Error('unknown outcome'); }, config));
  const file = path.join(budget.ledgerDir(root), budget.runKey('s') + '.json'), before = fs.readFileSync(file);
  assert.equal(budget.read(root, 's').records.incerte, 1);
  assert.equal(rollback.rollback(root).refused.code, 'ROLLBACK_UNSAFE');
  assert.equal(fs.readFileSync(path.join(root, 'kit.txt'), 'utf8'), 'new');
  assert.deepEqual(fs.readFileSync(file), before);
  assert.throws(() => budget.admit(root, { ...request, requestId: 'second' }, config), { code: 'BUDGET_DENIED' });
});
test('unreadable newer grant schema fails closed before touching files', t => {
  const root = setup(t), dir = path.join(root, '.git/claude-routing-work');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'active.json'), JSON.stringify({ schemaVersion: 999, id: 'unknown' }));
  assert.equal(rollback.rollback(root).refused.code, 'ROLLBACK_UNSAFE');
  assert.equal(fs.readFileSync(path.join(root, 'kit.txt'), 'utf8'), 'new');
});

test('legacy Git and non-Git projects cannot bypass the barrier, including dry runs', t => {
  const root = setup(t), kit = fs.readFileSync(path.join(root, 'kit.txt'));
  for (const options of [{}, { dry: true }, { force: true }, { suspended: true }]) {
    assert.equal(rollback.rollback(root, options).refused.code, 'ROLLBACK_UNSAFE');
    assert.deepEqual(fs.readFileSync(path.join(root, 'kit.txt')), kit);
  }
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  assert.equal(rollback.rollback(root).refused.code, 'ROLLBACK_UNSAFE');
  assert.deepEqual(fs.readFileSync(path.join(root, 'kit.txt')), kit);
});
test('unknown ledger schema cannot permit restore or deletion', t => {
  const root = setup(t), dir = budget.ledgerDir(root);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, budget.runKey('s') + '.json');
  const data = Buffer.from('{"schemaVersion":999}');
  fs.writeFileSync(file, data);
  assert.equal(rollback.rollback(root).refused.code, 'ROLLBACK_UNSAFE');
  assert.equal(fs.readFileSync(path.join(root, 'kit.txt'), 'utf8'), 'new');
  assert.deepEqual(fs.readFileSync(file), data);
});
