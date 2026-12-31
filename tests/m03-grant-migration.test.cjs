'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const state = require('../.claude/routing/state.cjs');
const admission = require('../.claude/routing/formal/admission.cjs');
const { validateGrant } = require('../.claude/routing/formal/contracts.cjs');
const { canonicalize } = require('../.claude/routing/formal/config.cjs');
const id = '11111111-1111-4111-8111-111111111111', h = 'a'.repeat(64);
const cert = { schemaVersion: 1, runId: 'run', stageId: 'stage', session: 'session', requestId: 'req', reviewId: id, solutionDigest: h, baselineDigest: h, policyDigest: h, inputDigest: h, receiptsDigest: h };
const v2 = { schemaVersion: 2, id, session: 'session', generation: '1', revision: 1, phase: 'OPEN', requestId: 'req', requestDigest: h };
const v3 = { ...v2, schemaVersion: 3, admission: cert };
const tmp = t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm03-grant-'));
  assert.equal(require('node:child_process').spawnSync('git', ['init', '-q'], { cwd: root }).status, 0);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = state.stateDir(root); fs.mkdirSync(dir, { recursive: true }); return dir;
};
const put = (dir, value) => fs.writeFileSync(path.join(dir, 'active.json'), typeof value === 'string' ? value : canonicalize(value));
test('schema and strict migration parsing', t => {
  const dir = tmp(t);
  for (const grant of [v2, v3]) { assert.equal(validateGrant(grant).ok, true); put(dir, grant); assert.deepEqual(state.readGrant(dir), grant); }
  for (const grant of [{ ...v2, admission: cert }, { ...v3, extra: true }, { ...v3, admission: { ...cert, extra: true } }, { ...v3, admission: { ...cert, session: 'other' } }, { ...v3, generation: '-1' }]) {
    assert.equal(validateGrant(grant).ok, false); put(dir, grant); assert.throws(() => state.readGrant(dir), { code: 'FV_UNCERTAIN' });
  }
  put(dir, JSON.stringify(v3, null, 2)); assert.throws(() => state.readGrant(dir), { code: 'FV_UNCERTAIN' });
  put(dir, '{"id":"a","id":"b","session":"s"}'); assert.throws(() => state.readGrant(dir), { code: 'FV_UNCERTAIN' });
  put(dir, { id, session: 'session' }); const legacy = state.readGrant(dir); assert.equal(legacy.generation, 'legacy');
  const bound = state.bind(dir, legacy, 'worker'); assert.equal(bound.schemaVersion, 2); assert.equal(bound.admission, undefined);
  assert.deepEqual(state.drain(dir, id, { timeoutMs: 0, stop: () => 'cessato' }), { drained: true });
  assert.equal(state.release(dir, id).schemaVersion, 2); assert.equal(state.readGrant(dir), null);
});
test('v3 remains fail closed without host context', t => {
  const dir = tmp(t); put(dir, v3);
  assert.throws(() => state.bind(dir, v3, 'worker'), { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.throws(() => state.authorize(dir, { ...v2, admission: cert }, () => []), { code: 'FV_ADMISSION_UNTRUSTED' });
  assert.deepEqual(state.readGrant(dir), v3);
});
test('identity, revision and generation prevent stale binding and reuse', t => {
  const dir = tmp(t); put(dir, v3);
  for (const seen of [{ ...v3, revision: 0 }, { ...v3, generation: '2' }, { ...v3, admission: { ...cert, inputDigest: 'b'.repeat(64) } }, { ...v3, schemaVersion: 2 }]) assert.throws(() => state.bind(dir, seen, 'worker'), { code: 'FV_STALE' });
  for (const request of [{ ...v2, admission: { ...cert, inputDigest: 'b'.repeat(64) } }, { ...v2, admission: cert, revision: 2 }, { ...v2, admission: cert, generation: '2' }, v2]) assert.throws(() => state.authorize(dir, request, () => []), { code: 'FV_CONFLICT' });
});
test('v3 reference survives lifecycle with simulated authority only', t => {
  const dir = tmp(t); put(dir, v3);
  const root = path.dirname(path.dirname(dir));
  t.mock.method(admission, 'revalidateProtectedReference', () => ({ host: { root, identity: { requestDigest: h } } }));
  const bound = state.bind(dir, v3, 'worker'); assert.deepEqual(bound.admission, cert);
  const started = state.begin(dir, bound, 'worker', { id: 'tool', tool: 'Edit', kind: 'edit' }); assert.deepEqual(started.admission, cert);
  assert.equal(state.complete(dir, { agent: 'worker', toolUseId: 'tool' }), true); assert.deepEqual(state.readGrant(dir).admission, cert);
  assert.deepEqual(state.drain(dir, id, { timeoutMs: 0, stop: () => 'cessato' }), { drained: true }); assert.deepEqual(state.readGrant(dir).admission, cert);
  assert.deepEqual(state.release(dir, id).admission, cert); assert.equal(state.readGrant(dir), null);
});
test('revoca delle premesse nega nuove operazioni con autorità simulata', t => {
  const dir = tmp(t); put(dir, v3);
  const root = path.dirname(path.dirname(dir));
  let valid = true;
  t.mock.method(admission, 'revalidateProtectedReference', () => {
    if (!valid) throw Object.assign(Error('premesse cambiate'), { code: 'FV_ADMISSION_STALE' });
    return { host: { root, identity: { requestDigest: h } } };
  });
  const bound = state.begin(dir, v3, 'worker', { id: 'one', tool: 'Edit', kind: 'edit' });
  assert.equal(state.complete(dir, { agent: 'worker', toolUseId: 'one' }), true);
  valid = false;
  assert.throws(() => state.begin(dir, state.readGrant(dir), 'worker', { id: 'two', tool: 'Edit', kind: 'edit' }), { code: 'FV_ADMISSION_STALE' });
  assert.equal(state.readGrant(dir).inFlight, undefined);
  assert.equal(bound.admission.inputDigest, h);
});
