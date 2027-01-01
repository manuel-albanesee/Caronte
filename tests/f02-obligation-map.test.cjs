'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compileObligations } = require('../.claude/routing/factory/obligation-map.cjs');
const item = (taskId, dependsOn = []) => ({ requirementId: 'r', propertyId: 'p', obligationId: 'o-' + taskId, stageId: 's-' + taskId, taskId, dependsOn, role: 'proof', profile: 'reviewer' });
const compile = obligations => compileObligations({ planId: 'pilot', revision: 1, maxTasks: 10, obligations });
test('la compilazione è deterministica e usa il validatore DAG reale', () => {
  const a = item('a'), b = item('b', ['a']);
  assert.deepEqual(compile([a, b]), compile([b, a]));
  assert.throws(() => compile([item('a', ['b']), item('b', ['a'])]), { code: 'FV_PLAN_INVALID' });
  assert.throws(() => compile([a, item('b', ['missing'])]), { code: 'FV_PLAN_INVALID' });
});
test('duplicati e ruoli ignoti sono rifiutati', () => {
  assert.throws(() => compile([item('a'), item('a')]), /duplicata/);
  assert.throws(() => compile([{ ...item('a'), role: 'other' }]), /non valido/);
});
