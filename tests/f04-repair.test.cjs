'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../formal/synthesis/check.cjs');
const { repair } = require('../.claude/routing/factory/repair.cjs');
test('controesempio vero al confine e riparazione su dominio limitato', () => {
  const bad = check({ op: 'lt' }); assert.equal(bad.status, 'counterexample'); assert.equal(bad.input.a, bad.input.b);
  const result = repair({ candidates: [{ op: 'lt' }, { op: 'le' }], maxCandidates: 3, maxSolverCalls: 5 });
  assert.equal(result.status, 'found-in-domain'); assert.equal(result.examples.length, 1); assert.equal(result.candidate.op, 'le');
});
test('ripetizione e budget arrestano; timeout non è successo', () => {
  assert.equal(repair({ candidates: [{ op: 'lt' }, { op: 'lt' }], maxCandidates: 3, maxSolverCalls: 5 }).status, 'repeated');
  assert.equal(repair({ candidates: [{ op: 'lt' }], maxCandidates: 3, maxSolverCalls: 1 }).status, 'solver-limit');
  assert.equal(check({ op: 'lt' }, { z3: { file: '/unused' }, spawn: () => ({ error: { code: 'ETIMEDOUT' } }) }).status, 'timeout');
});
