'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeSchedule } = require('../.claude/routing/formal/schedule.cjs');
const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['x', 'y'] }] };
const input = () => ({ runId: 'r', revision: 1, declaredPlan: structuredClone(plan), effectivePlan: structuredClone(plan), manifest: { stages: ['a'] }, policy: { mode: 'enforce', v: 1 }, hostConstraints: { costs: { x: 1, y: 2 }, budget: 2 }, witness: { a: { start: 0, profile: 'x' } }, solverId: 'z3-test', checkerVersion: '1', maxTasks: 10 });
test('la soluzione ricontrolla il testimone e si separa dai dati mutabili', () => {
  const i = input(), result = makeSchedule(i); i.witness.a.start = 7; i.effectivePlan.tasks[0].duration = 9;
  assert.equal(result.schedule.witness.a.start, 0);
  assert.throws(() => makeSchedule(i), /Testimone non valido/);
  const missing = input(); missing.witness = {}; assert.throws(() => makeSchedule(missing), /incompleto/);
});
test('identità canonica sensibile a revisione, profilo, costo e durata', () => {
  const i = input(), original = makeSchedule(i).digest;
  assert.equal(makeSchedule({ ...i, policy: { v: 1, mode: 'enforce' } }).digest, original);
  for (const mutate of [x => x.revision++, x => { x.witness.a.profile = 'y'; }, x => { x.hostConstraints.costs.x++; }, x => { x.effectivePlan.tasks[0].duration++; }]) {
    const altered = input(); mutate(altered); assert.notEqual(makeSchedule(altered).digest, original);
  }
});
