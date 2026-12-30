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

test('intersezione dei profili non inventa scelte e segnala la fase', () => {
  const { constrainProfiles } = require('../.claude/routing/formal/plan.cjs');
  const p = structuredClone(plan); p.tasks[0].stage = 'build';
  assert.deepEqual(constrainProfiles(p, { stages: [{ id: 'build', profile: 'x' }] }, ['x', 'y']).plan.tasks[0].allowedProfiles, ['x']);
  assert.deepEqual(constrainProfiles(p, { stages: [{ id: 'build', profile: 'x' }] }, ['y']), { ok: false, code: 'FV_PROFILE_EMPTY', stageId: 'build', taskId: 'a' });
});
test('pubblicazione verifica il vincitore e conserva la revisione sotto lock', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { publishSchedule } = require('../.claude/routing/formal/schedule.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-'));
  try {
    const first = input(); first.revision = 0;
    const winner = publishSchedule(dir, first, -1);
    const second = input(); second.revision = 1; second.witness.a.profile = 'y';
    assert.deepEqual(publishSchedule(dir, second, 0), winner);
    second.effectivePlan.tasks[0].duration = 2;
    assert.throws(() => publishSchedule(dir, second, 0, { started: ['a'] }), { code: 'FV_SCHEDULE_STARTED' });
    fs.writeFileSync(path.join(dir, 'schedule-active.json'), '{}');
    assert.throws(() => publishSchedule(dir, first, 0), /non valida/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
