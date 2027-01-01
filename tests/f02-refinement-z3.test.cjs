'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyRefinement } = require('../.claude/routing/factory/refine.cjs');
const v = name => ({ op: 'var', name });
const not = arg => ({ op: 'not', arg });
const and = (left, right) => ({ op: 'and', left, right });
const child = (id, precondition, conclusion) => ({ id, precondition, conclusion });
test('Z3 verifica copertura e precondizioni, senza vacuità', () => {
  const p = v('p'), q = v('q'), common = v('context');
  const input = { assumptions: common, parent: and(p, q), children: [child('a', common, p), child('b', common, q)], requiredIds: ['a', 'b'] };
  assert.deepEqual(verifyRefinement(input), { ok: true });
  assert.equal(verifyRefinement({ ...input, children: [input.children[0]] }).code, 'FV_COVERAGE');
  assert.equal(verifyRefinement({ ...input, children: [input.children[0], child('b', not(common), q)] }).code, 'FV_PRECONDITIONS');
  assert.equal(verifyRefinement({ ...input, children: [input.children[0], child('b', common, p)] }).code, 'FV_COVERAGE');
  assert.throws(() => verifyRefinement({ ...input, parent: { op: 'raw', text: '(exit)' } }), /Formula non valida/);
});

test('DAG compilato viene risolto e pubblicato stabilmente con Z3 reale', t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { compileObligations } = require('../.claude/routing/factory/obligation-map.cjs');
  const { solvePlan } = require('../.claude/routing/formal/planner.cjs');
  const { publishSchedule } = require('../.claude/routing/formal/schedule.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f02-schedule-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const item = (id, dependsOn) => ({ requirementId: 'r', propertyId: 'p', obligationId: 'o-' + id, stageId: 's-' + id, taskId: id, role: 'proof', profile: 'reviewer', dependsOn });
  const compiled = compileObligations({ planId: 'pilot', revision: 1, maxTasks: 10, obligations: [item('a', []), item('b', ['a'])] });
  const host = { costs: { reviewer: 1 }, budget: 2 };
  const solved = solvePlan(compiled.plan, host, { timeoutMs: 3000 });
  assert.equal(solved.code, 'FV_PLAN_SAT');
  const input = { runId: 'pilot', revision: 0, declaredPlan: compiled.plan, effectivePlan: compiled.plan, manifest: { mapping: compiled.mapping }, policy: { mode: 'enforce' }, hostConstraints: host, witness: solved.witness, solverId: solved.solver.sha256, checkerVersion: '1', maxTasks: 10 };
  const first = publishSchedule(dir, input, -1);
  assert.equal(publishSchedule(dir, input, -1).digest, first.digest);
  assert.equal(solvePlan(compiled.plan, { ...host, budget: 1 }, { timeoutMs: 3000 }).code, 'FV_PLAN_UNSAT');
});
