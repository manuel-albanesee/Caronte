'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vectors = require('../formal/lean/admission-vectors.json');
const { admit } = require('../formal/lean/admission.cjs');
const { compose } = require('../.claude/routing/formal/contracts.cjs');

test('vettori Lean: decisione pura su revisione, profilo, appartenenza e risorsa', () => {
  for (const [revision, solutionRevision, profile, solutionProfile, member, resource, expected] of vectors.admission) {
    assert.equal(admit({ revision, solutionRevision, profile, solutionProfile, member, resource }), expected);
  }
});
test('vettori Lean: composizione con diniego storico e modalità sconosciuta', () => {
  for (const [historical, formal, mode, expected] of vectors.composition) {
    assert.equal(compose(historical ? 'allow' : 'deny', formal ? 'allow' : 'deny', mode).final, expected ? 'allow' : 'deny');
  }
});
