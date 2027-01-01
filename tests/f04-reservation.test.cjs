'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkReservation, replay } = require('../formal/synthesis/reservation-check.cjs');
test('Z3 trova una divergenza e replay usa reserve reale', () => {
  const wrong = checkReservation({ op: 'lt' });
  assert.equal(wrong.status, 'counterexample');
  assert.equal(wrong.input.consumed + wrong.input.reserved + wrong.input.quota, wrong.input.limit);
  assert.deepEqual(replay(wrong.input, { op: 'lt' }), { expected: true, actual: false });
  assert.deepEqual(replay(wrong.input, { op: 'le' }), { expected: true, actual: true });
  assert.equal(checkReservation({ op: 'le' }).status, 'equivalent-in-domain');
  const { repair } = require('../.claude/routing/factory/repair.cjs');
  const fixed = repair({ candidates: [{ op: 'lt' }, { op: 'le' }], reservation: true, maxCandidates: 3, maxSolverCalls: 5 });
  assert.equal(fixed.status, 'found-in-domain');
  assert.equal(fixed.examples.length, 1);
});
test('stati fuori dominio e tempi scaduti sono negati', () => {
  assert.throws(() => replay({ consumed: 8, reserved: 3, quota: 0, limit: 10 }, { op: 'le' }), /non valido/);
  assert.equal(checkReservation({ op: 'lt' }, { z3: { file: '/unused' }, spawn: () => ({ error: { code: 'ETIMEDOUT' } }) }).status, 'timeout');
});
