'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const B = require('../.claude/routing/formal/budget.cjs');
const config = { mode: 'enforce', budgetMode: 'reserve', budgetLimitTokens: 100, budgetSlots: 1, lockWaitMs: 10000, auditRetentionDays: 1 };
const setup = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-race-'));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  return root;
};
const req = (requestId, decisionDigest = 'decision-1') => ({ session: 'same-session', requestId, requestDigest: 'body', decisionDigest, kind: 'delega' });

test('concurrent processes share one session ledger and only one reservation succeeds', async t => {
  const root = setup(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = `const B = require(${JSON.stringify(require.resolve('../.claude/routing/formal/budget.cjs'))});
    const request = ${JSON.stringify(req('placeholder'))}; request.requestId = process.argv[2];
    try { B.guarded(process.argv[1], request, () => {}, ${JSON.stringify(config)}); console.log('accepted'); }
    catch (e) { console.log(e.code); }`;
  const child = id => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['-e', script, root, id]); let out = '';
    p.stdout.on('data', x => { out += x; }); p.on('error', reject); p.on('close', code => code ? reject(Error('child failed')) : resolve(out.trim()));
  });
  const results = await Promise.all([child('request-a'), child('request-b')]);
  assert.deepEqual(results.sort(), ['BUDGET_DENIED', 'accepted'].sort());
  assert.equal(B.read(root, 'same-session').reserved, 100);
});

test('uncertain failure survives restart and cannot be reclaimed by retention', t => {
  const root = setup(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => B.guarded(root, req('a'), () => { throw Error('unknown outcome'); }, config));
  const file = path.join(B.ledgerDir(root), B.runKey('same-session') + '.json');
  fs.utimesSync(file, 1, 1);
  B.admit(root, { ...req('other'), session: 'other-session' }, config);
  const script = `const B=require(${JSON.stringify(require.resolve('../.claude/routing/formal/budget.cjs'))}); try { B.admit(process.argv[1], ${JSON.stringify(req('b'))}, ${JSON.stringify(config)}); process.exit(2); } catch(e) { console.log(e.code); }`;
  const p = spawnSync(process.execPath, ['-e', script, root], { encoding: 'utf8' });
  assert.equal(p.status, 0); assert.equal(p.stdout.trim(), 'BUDGET_DENIED');
  assert.equal(B.read(root, 'same-session').records.incerte, 1);
});

test('decision change conflicts; proven refusal compensates and closed identity cannot be replayed', t => {
  const root = setup(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  B.admit(root, req('a'), config);
  assert.throws(() => B.admit(root, req('a', 'decision-2'), config), { code: 'BUDGET_CONFLICT' });
  const other = { ...req('b'), session: 'separate' };
  assert.throws(() => B.guarded(root, other, () => { throw Object.assign(Error('before commit'), { budgetNotStarted: true }); }, config));
  assert.equal(B.read(root, 'separate').reserved, 0);
  assert.throws(() => B.admit(root, other, config), { code: 'BUDGET_CONFLICT' });
});
