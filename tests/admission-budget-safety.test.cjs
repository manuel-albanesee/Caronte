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
    process.on('message', () => {
      try { B.guarded(process.argv[1], request, () => {}, ${JSON.stringify(config)}); process.send('accepted'); }
      catch (e) { process.send(e.code); }
    }); process.send('ready');`;
  const children = ['request-a', 'request-b'].map(id => spawn(process.execPath, ['-e', script, root, id], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] }));
  t.after(() => children.forEach(p => p.kill()));
  const message = p => new Promise((resolve, reject) => { p.once('message', resolve); p.once('error', reject); p.once('exit', code => reject(Error('child exited: ' + code))); });
  await Promise.all(children.map(message));
  const pending = children.map(message);
  children.forEach(p => p.send('start'));
  const results = await Promise.all(pending);
  assert.deepEqual([...results].sort(), ['BUDGET_DENIED', 'accepted'].sort());
  const winner = ['request-a', 'request-b'][results.indexOf('accepted')];
  const restart = spawnSync(process.execPath, ['-e', `const B=require(${JSON.stringify(require.resolve('../.claude/routing/formal/budget.cjs'))});
    try { B.admit(process.argv[1], {...${JSON.stringify(req('placeholder', 'decision-2'))}, requestId:process.argv[2]}, ${JSON.stringify(config)}); process.exit(2); }
    catch(e) { console.log(e.code); }`, root, winner], { encoding: 'utf8' });
  assert.equal(restart.status, 0); assert.equal(restart.stdout.trim(), 'BUDGET_CONFLICT');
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

test('isolated certified publication binds host identity and actual certificate, and compensates only proven precommit failure', t => {
  const root = setup(); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = require('../.claude/routing/state.cjs');
  const delivery = require('../.claude/routing/delivery.cjs');
  const admissions = require('../.claude/routing/formal/admission.cjs');
  const { digestOf } = require('../.claude/routing/formal/config.cjs');
  const dir = state.stateDir(root), hash = 'a'.repeat(64), reviewId = '00000000-0000-0000-0000-000000000001';
  const event = { session_id: 'session', tool_use_id: 'req', tool_input: { subagent_type: 'x', prompt: 'host' } };
  const request = { id: reviewId, session: 'session', requestId: 'req', requestDigest: digestOf({ id: reviewId, session: 'session', profile: 'x', prompt: 'host' }), decisionDigest: 'forged' };
  const cert = { schemaVersion: 1, runId: 'run', stageId: 's', session: 'session', requestId: 'req', reviewId,
    solutionDigest: hash, baselineDigest: hash, policyDigest: hash, inputDigest: hash, receiptsDigest: hash };
  const context = { root, event }, binding = { runId: 'run', taskId: 's', revision: 1, solutionDigest: hash };
  const identity = { session: request.session, requestId: request.requestId, requestDigest: request.requestDigest };
  t.mock.method(admissions, 'readAuthority', () => ({ host: { root, identity } }));
  t.mock.method(admissions, 'revalidateProtectedReference', () => ({ host: { root, identity } }));
  t.mock.method(B, 'configOf', () => config);
  const publish = (r = request, c = cert, validate = () => [], verify = () => {}) =>
    delivery.publishBudgetedCertifiedGrant(dir, r, context, c, validate, verify, binding);
  const budgetLock = path.join(B.ledgerDir(root), B.runKey('session') + '.json.lock');
  const stateLock = path.join(dir, 'active.lock');
  const original = fs.linkSync; const nested = [];
  fs.linkSync = (a, b) => {
    if (b === budgetLock && fs.existsSync(stateLock)) nested.push('budget');
    if (b === stateLock && fs.existsSync(budgetLock)) nested.push('state');
    return original.call(fs, a, b);
  };
  try {
    assert.throws(() => publish(request, cert, () => { throw Error('rejected before commit'); }), /rejected before commit/);
    assert.equal(B.read(root, 'session').reserved, 0);
    assert.throws(() => publish(), { code: 'BUDGET_CONFLICT' });
    const second = { ...request, requestId: 'req2' }, cert2 = { ...cert, requestId: 'req2' };
    identity.requestId = 'req2'; event.tool_use_id = 'req2';
    assert.throws(() => publish(second, cert2, () => [], () => { throw Error('uncertain'); }), /uncertain/);
    assert.equal(B.read(root, 'session').records.incerte, 1);
    assert.throws(() => publish(second, cert2), { code: 'BUDGET_CONFLICT' });
    // New isolated session has one available quota for a successful publication.
    state.release(dir, reviewId);
    identity.session = 'success'; identity.requestId = 'req3'; event.session_id = 'success'; event.tool_use_id = 'req3';
    identity.requestDigest = digestOf({ id: reviewId, session: 'success', profile: 'x', prompt: 'host' });
    const third = { ...request, session: 'success', requestId: 'req3', requestDigest: identity.requestDigest };
    const cert3 = { ...cert, session: 'success', requestId: 'req3' };
    const grant = publish(third, cert3);
    assert.equal(grant.schemaVersion, 3);
    assert.equal(B.read(root, 'success').reserved, 100);
    assert.equal(publish({ ...third, decisionDigest: 'another-forgery' }, cert3).generation, grant.generation);
    assert.throws(() => publish(third, { ...cert3, inputDigest: 'b'.repeat(64) }), { code: 'BUDGET_CONFLICT' });
    assert.deepEqual(nested, []);
  } finally { fs.linkSync = original; }
});
