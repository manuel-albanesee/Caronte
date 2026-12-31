'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { dispatchGraph, readiness } = require('../.claude/routing/formal/dispatch.cjs');
const task = (taskId, worktreeId, extra = {}) => ({ taskId, worktreeId, access: 'write', duration: 1, dependsOn: [], allowedProfiles: ['x'], ...extra });
const plan = { schemaVersion: 1, planId: 'p', tasks: [task('a', 'main'), task('b', 'main'), task('c', 'other')] };
const input = { runId: 'r', revision: 0, declaredPlan: plan, effectivePlan: plan, manifest: {}, policy: {}, hostConstraints: { costs: { x: 1 } }, witness: { a: { start: 0, profile: 'x' }, b: { start: 1, profile: 'x' }, c: { start: 0, profile: 'x' } }, solverId: 'z3', checkerVersion: '1', maxTasks: 10 };
test('conflitti orientati e rilascio reale, nessun arco indipendente', () => {
  assert.deepEqual(dispatchGraph(input).resource, { a: [], b: ['a'], c: [] });
  const state = { passed: () => true, released: () => false };
  assert.equal(readiness(input, 'b', state).code, 'FV_DISPATCH_WAIT');
  assert.equal(readiness(input, 'c', state).code, 'FV_DISPATCH_READY');
  assert.equal(readiness(input, 'b', { ...state, released: () => true }).code, 'FV_DISPATCH_READY');
});
test('testimone invalido non genera precedenze', () => {
  const bad = structuredClone(input); bad.witness.b.start = 0;
  assert.throws(() => dispatchGraph(bad), /Testimone non valido/);
});

test('consultazione senza autorità blocca senza creare stato', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { consultPlan } = require('../.claude/routing/formal/planner.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consult-'));
  try {
    const run = { root: dir, stateDir: path.join(dir, 'state'), data: { runId: 'r', stages: [] } };
    for (let i = 0; i < 10; i++) assert.deepEqual(consultPlan(run, 'a', {}, { requireAuthority: true }), { stage: 'a', outcome: 'blocked', code: 'FV_SCHEDULE_AUTHORITY_UNAVAILABLE', solutionRef: null });
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('gate ICM nega prima di concedere la fase quando è richiesta autorità', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { gate } = require('../.claude/routing/icm.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-schedule-'));
  try {
    const run = { root: dir, stateDir: path.join(dir, 'state'), data: { runId: 'r', requireSchedule: true, stages: [{ id: 'a', dependsOn: [] }] } };
    assert.throws(() => gate(run, 'a'), { code: 'FV_SCHEDULE_AUTHORITY_UNAVAILABLE' });
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('fine dello slot e conflitto della stessa risorsa senza arco per task indipendente', () => {
  const changed = structuredClone(input);
  changed.declaredPlan.tasks[0].duration = 2;
  changed.declaredPlan.tasks[0].reservation = 'db';
  changed.declaredPlan.tasks[1].worktreeId = 'different';
  changed.declaredPlan.tasks[1].reservation = 'db';
  changed.effectivePlan = structuredClone(changed.declaredPlan);
  changed.witness.b.start = 2;
  const graph = dispatchGraph(changed);
  assert.equal(graph.slots.a.end, 2);
  assert.deepEqual(graph.resource, { a: [], b: ['a'], c: [] });
});
