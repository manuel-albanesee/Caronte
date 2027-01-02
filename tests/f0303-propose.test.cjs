'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { propose } = require('../formal/synthesis/propose.cjs');
const target = { op: 'le', left: ['consumed', 'quota', 'reserved'], right: ['limit'] };
const input = { operators: ['le'], target, samples: [], maxCandidates: 1000 };
const spy = () => { throw Error('unexpected external call'); };
test('zero profile: deterministic real Z3 succeeds with throwing provider, routing and retrieval spies', () => {
  const r = propose(input, { allowLLM: true, profile: 'zero', provider: spy, routing: spy, retrieval: spy });
  assert.equal(r.status, 'found'); assert.equal(r.source, 'local'); assert.deepEqual(r.calls, { provider: 0, routing: 0, retrieval: 0 }); assert.equal(r.nativePath, 'unobserved');
});
test('provider gated by consent, profile, local success and solver failure', () => {
  for (const opts of [{ profile: 'zero', allowLLM: true }, { profile: 'simulated', allowLLM: false }]) assert.equal(propose({ ...input, maxCandidates: 1 }, { ...opts, provider: spy }).calls.provider, 0);
  assert.equal(propose(input, { profile: 'simulated', allowLLM: true, provider: spy }).source, 'local');
  assert.equal(propose(input, { profile: 'simulated', allowLLM: true, provider: spy, z3: { code: 'FV_Z3_MISSING' } }).calls.provider, 0);
});
test('only public fields and minimized counterexample passed to simulated provider, then same parser and real Z3 verify', () => {
  let received;
  const ce = { values: { consumed: 0, limit: 1, quota: 1, reserved: 0, secret: 'private' }, expected: true, privateOracle: 'private' };
  const r = propose({ ...input, maxCandidates: 1, privateOracle: 'secret', prompt: 'secret' }, { profile: 'simulated', allowLLM: true, counterexample: ce, provider: p => { received = p; p.spec.target.op = 'lt'; return target; } });
  assert.equal(r.status, 'found'); assert.equal(r.source, 'simulated'); assert.equal(r.local.status, 'limit'); assert.equal(r.calls.provider, 1);
  assert.deepEqual(Object.keys(received).sort(), ['counterexample', 'operators', 'spec']); assert(!JSON.stringify(received).includes('secret')); assert(!JSON.stringify(received).includes('private'));
  assert.equal(input.target.op, 'le');
});
test('reject contract mutation, invalid AST and valid but wrong predicate', () => {
  for (const candidate of [{ ...target, contract: { target: 'changed' } }, { ...target, op: 'lt' }, { op: 'le', left: ['quota'], right: ['limit'] }]) {
    const r = propose({ ...input, maxCandidates: 1 }, { profile: 'simulated', allowLLM: true, provider: () => candidate });
    assert(['invalid_response', 'rejected'].includes(r.status)); assert.equal(r.calls.provider, 1);
  }
});
