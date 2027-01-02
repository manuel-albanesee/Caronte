'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { enumerate, validateCandidate } = require('../formal/synthesis/enumerate.cjs');
const { selectStrategies } = require('../.claude/routing/factory/catalog.cjs');
test('catalogo locale e proposte vengono filtrate e ordinate dalla policy', () => {
  const options = { domain: 'reservation', allowedIds: ['reservation-v1'] };
  assert.equal(selectStrategies(options)[0].id, 'reservation-v1');
  assert.deepEqual(selectStrategies({ ...options, proposedIds: ['fake', 'reservation-v1'] }), selectStrategies({ ...options, proposedIds: ['reservation-v1', 'fake'] }));
  assert.deepEqual(selectStrategies({ ...options, proposedIds: ['fake'] }), []);
});
test('enumerazione deterministica verifica la soglia e segnala spazio esaurito', () => {
  const input = { variables: ['quota', 'limit'], operators: ['le', 'lt'], target: { op: 'le', left: 'quota', right: 'limit' }, samples: [{ values: { quota: 10, limit: 10 }, expected: true }, { values: { quota: 11, limit: 10 }, expected: false }] };
  const found = enumerate(input);
  assert.equal(found.status, 'found'); assert.deepEqual(found.candidate, input.target);
  assert.deepEqual(enumerate({ ...input, variables: [...input.variables].reverse(), operators: [...input.operators].reverse() }), found);
  assert.equal(enumerate({ ...input, operators: [] }).status, 'exhausted');
  assert.throws(() => validateCandidate({ ...input.target, contract: 'changed' }, input.variables, input.operators), /non valido/);
});
