'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePlan, indexStages } = require('../.claude/routing/formal/plan.cjs');
const task = (taskId, stage, dependsOn = []) => ({ taskId, ...(stage ? { stage } : {}), dependsOn, duration: 1, worktreeId: 'main', access: 'read', allowedProfiles: ['analisi'] });
const manifest = { stages: [{ id: 'a', dependsOn: [] }, { id: 'b', dependsOn: ['a'] }, { id: 'c', dependsOn: ['a'] }] };
const plan = tasks => ({ schemaVersion: 1, planId: 'p', tasks });
const check = tasks => {
  const p = plan(tasks); assert.equal(validatePlan(p, { maxTasks: 10 }).ok, true); return indexStages(p, manifest);
};
test('la corrispondenza rifiuta stage duplicati, sconosciuti, mancanti e ausiliari', () => {
  const base = [task('a', 'a'), task('b', 'b', ['a']), task('c', 'c', ['a'])];
  for (const [tasks, field] of [
    [[...base, task('other', 'a')], 'duplicateStage'],
    [[...base, task('other', 'z')], 'unknownStage'],
    [base.slice(0, 2), 'missingStage'],
    [[...base, task('other')], 'auxiliaryTask'],
  ]) assert.equal(check(tasks).field, field);
});
test('le precedenze manifest devono esistere direttamente o transitivamente', () => {
  assert.equal(check([task('a', 'a'), task('b', 'b', ['a']), task('c', 'c', ['b'])]).ok, true);
  assert.deepEqual(check([task('a', 'a'), task('b', 'b', ['a']), task('c', 'c')]), { ok: false, code: 'FV_PLAN_INVALID', field: 'manifestDependency', taskId: 'c' });
});
