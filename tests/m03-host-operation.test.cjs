'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const S = require('../.claude/routing/state.cjs');
const { canonicalize, digestOf } = require('../.claude/routing/formal/config.cjs');
const id = '11111111-1111-4111-8111-111111111111', h = 'a'.repeat(64);
const admission = { schemaVersion: 1, runId: 'run', stageId: 'stage', session: 's', requestId: 'req', reviewId: id, solutionDigest: h, baselineDigest: h, policyDigest: h, inputDigest: h, receiptsDigest: h };
const grant = { schemaVersion: 3, id, session: 's', generation: '1', revision: 2, phase: 'BOUND', agent: 'worker', requestId: 'req', requestDigest: h, admission };
const expected = { grantId: id, generation: '1', revision: 2, requestId: 'req', decisionDigest: digestOf(admission), agent: 'worker' };
const op = { id: 'tool', tool: 'Edit', kind: 'edit', path: 'src/a.js' };
const authority = require('../.claude/routing/formal/admission.cjs');
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'host-op-'));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = S.stateDir(root);
  fs.mkdirSync(path.join(dir, id), { recursive: true });
  fs.writeFileSync(path.join(dir, id, 'plan.json'), JSON.stringify({ files: ['src/a.js'] }));
  fs.writeFileSync(path.join(dir, 'active.json'), canonicalize(grant));
  t.mock.method(authority, 'revalidateProtectedReference', () => { assert.equal(fs.existsSync(path.join(dir, 'active.lock')), true); return ({ host: { root, reviewId: id, identity: { session: 's', requestId: 'req', requestDigest: h } } }); });
  return dir;
}
test('decision, generation and revision are checked under lock; completed IDs survive restart', t => {
  const dir = setup(t), file = path.join(dir, 'active.json'), before = fs.readFileSync(file, 'utf8');
  assert.throws(() => S.hostOperation(dir, {...expected, revision: undefined}, 'begin', op), { code: 'FV_MEDIATION_INVALID' });
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  for (const bad of [{...expected, revision: 1}, {...expected, generation: '2'}, {...expected, decisionDigest: 'b'.repeat(64)}, {...expected, requestId: 'other'}, {...expected, agent: 'other'}]) {
    assert.throws(() => S.hostOperation(dir, bad, 'begin', op), { code: 'FV_STALE' });
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
  assert.throws(() => S.hostOperation(dir, expected, 'complete', { id: 'missing' }), { code: 'FV_MEDIATION_REPLAY' });
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.throws(() => S.hostOperation(dir, expected, 'begin', { ...op, path: 'src/other.js' }), { code: 'FV_MEDIATION_SCOPE' });
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  const root = path.dirname(path.dirname(dir));
  fs.symlinkSync(root, path.join(root, 'src'));
  assert.throws(() => S.hostOperation(dir, expected, 'begin', op), { code: 'FV_MEDIATION_SCOPE' });
  fs.unlinkSync(path.join(root, 'src'));
  S.hostOperation(dir, expected, 'begin', op);
  assert.throws(() => S.hostOperation(dir, expected, 'begin', op), { code: 'FV_MEDIATION_REPLAY' });
  S.hostOperation(dir, expected, 'complete', { id: op.id });
  assert.throws(() => S.hostOperation(dir, expected, 'complete', { id: op.id }), { code: 'FV_MEDIATION_REPLAY' });
  const script = `const A=require(${JSON.stringify(require.resolve('../.claude/routing/formal/admission.cjs'))}); A.revalidateProtectedReference=()=>({host:{root:process.argv[2], reviewId:${JSON.stringify(id)}, identity:{session:'s',requestId:'req',requestDigest:${JSON.stringify(h)}}}}); const S=require(${JSON.stringify(require.resolve('../.claude/routing/state.cjs'))}); try { S.hostOperation(process.argv[1], ${JSON.stringify(expected)}, 'begin', ${JSON.stringify(op)}); process.exit(2); } catch(e) { console.log(e.code); }`;
  const child = spawnSync(process.execPath, ['-e', script, dir, path.dirname(path.dirname(dir))], { encoding: 'utf8' });
  assert.equal(child.status, 0); assert.equal(child.stdout.trim(), 'FV_MEDIATION_REPLAY');
  assert.equal(S.readGrant(dir).hostOperations.tool, 'done');
  fs.unlinkSync(file);
  assert.throws(() => S.hostOperation(dir, expected, 'begin', op), { code: 'FV_STALE' });
  assert.equal(fs.existsSync(file), false);
});
test('two processes cannot begin the same operation', async t => {
  const dir = setup(t);
  const script = `const A=require(${JSON.stringify(require.resolve('../.claude/routing/formal/admission.cjs'))}); A.revalidateProtectedReference=()=>({host:{root:process.argv[2], reviewId:${JSON.stringify(id)}, identity:{session:'s',requestId:'req',requestDigest:${JSON.stringify(h)}}}}); const S=require(${JSON.stringify(require.resolve('../.claude/routing/state.cjs'))}); process.on('message',()=>{ try { S.hostOperation(process.argv[1], ${JSON.stringify(expected)}, 'begin', ${JSON.stringify(op)}); process.send('ok'); } catch(e) { process.send(e.code); } }); process.send('ready');`;
  const children = [0, 1].map(() => spawn(process.execPath, ['-e', script, dir, path.dirname(path.dirname(dir))], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }));
  t.after(() => children.forEach(p => p.kill()));
  const message = p => new Promise((resolve, reject) => { p.once('message', resolve); p.once('error', reject); });
  await Promise.all(children.map(message)); const pending = children.map(message); children.forEach(p => p.send('start'));
  assert.deepEqual((await Promise.all(pending)).sort(), ['FV_MEDIATION_REPLAY', 'ok'].sort());
  assert.equal(S.readGrant(dir).hostOperations.tool, 'active');
});

test('real authority guard fails closed without protected host registry', t => {
  const dir = setup(t), file = path.join(dir, 'active.json'), before = fs.readFileSync(file, 'utf8');
  t.mock.restoreAll();
  assert.throws(() => S.hostOperation(dir, expected, 'begin', op), { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
