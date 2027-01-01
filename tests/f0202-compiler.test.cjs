'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProperty } = require('../.claude/routing/factory/refine.cjs');
const { compileRefinement, solveRefinement } = require('../.claude/routing/factory/obligation-map.cjs');
const v = name => ({ op: 'var', name });
function fixture() {
  const a = createProperty('a', ['x'], v('x'), v('x'));
  const b = createProperty('b', ['x'], v('x'), v('x'));
  const properties = [a, b];
  const roles = ['generation', 'proof', 'adversarial', 'acceptance'];
  const obligations = properties.flatMap((p, i) => roles.map((role, j) => ({ requirementId: 'r', propertyId: p.id, obligationId: `o${i}${j}`, stageId: `s${i}${j}`, taskId: `t${i}${j}`, role, profile: role === 'generation' ? 'writer' : 'reviewer', ...(role === 'generation' ? { dataDependencies: i ? [a.id] : [] } : {}) })));
  return { planId: 'pilot', revision: 1, maxTasks: 20, properties, obligations,
    rules: [{ kind: 'guard', parentId: b.id, assumptions: b.precondition, conclusion: b.conclusion, children: [{ propertyId: a.id, precondition: a.precondition, conclusion: a.conclusion }], requiredIds: [a.id] }] };
}
const manifestOf = c => ({ stages: c.plan.tasks.map(t => ({ id: t.stage, dependsOn: t.dependsOn.map(id => c.plan.tasks.find(x => x.taskId === id).stage), profile: t.allowedProfiles[0] })) });
test('canonical side map, derived data and proof edges and schema', () => {
  const f = fixture(), a = compileRefinement(f);
  const b = compileRefinement({ ...f, obligations: [...f.obligations].reverse(), properties: [...f.properties].reverse() });
  assert.deepEqual(a, b);
  assert.deepEqual(a.plan.tasks.find(t => t.taskId === 't10').dependsOn, ['t00']);
  assert.deepEqual(a.plan.tasks.find(t => t.taskId === 't11').dependsOn, ['t01', 't10']);
  assert.deepEqual(a.plan.tasks.find(t => t.taskId === 't13').dependsOn, ['t11', 't12']);
  assert.equal(a.mapping.length, 8);
  assert.deepEqual(Object.keys(a.plan.tasks[0]).sort(), ['access', 'allowedProfiles', 'dependsOn', 'duration', 'stage', 'taskId', 'worktreeId'].sort());
});
test('missing proof, duplicate identities, data cycle and invalid refinement fail closed', () => {
  const f = fixture();
  assert.throws(() => compileRefinement({ ...f, obligations: f.obligations.filter(x => x.taskId !== 't01') }), { code: 'FV_COVERAGE' });
  const dup = structuredClone(f); dup.obligations[1].taskId = dup.obligations[0].taskId;
  assert.throws(() => compileRefinement(dup));
  const cycle = structuredClone(f); cycle.obligations[0].dataDependencies = [cycle.properties[1].id];
  assert.throws(() => compileRefinement(cycle), { code: 'FV_PLAN_INVALID' });
  const bad = structuredClone(f); bad.rules[0].requiredIds = [];
  assert.throws(() => compileRefinement(bad), { code: 'FV_COVERAGE' });
});
test('real planner applies profile constraints and binds solution to contract revision', () => {
  const f = fixture(), c = compileRefinement(f), manifest = manifestOf(c);
  const opts = { manifest, authorizedProfiles: ['writer', 'reviewer'], host: { costs: { writer: 1, reviewer: 1 }, budget: 8 } };
  const one = solveRefinement(c, opts), two = solveRefinement(c, opts);
  assert.equal(one.code, 'FV_PLAN_SAT'); assert.deepEqual(one.solution, two.solution);
  assert.equal(solveRefinement(c, { ...opts, authorizedProfiles: ['writer'] }).code, 'FV_PROFILE_EMPTY');
  assert.equal(solveRefinement(c, { ...opts, host: { ...opts.host, budget: 7 } }).code, 'FV_PLAN_UNSAT');
  const revised = solveRefinement(compileRefinement({ ...f, revision: 2 }), opts);
  assert.equal(revised.code, 'FV_PLAN_SAT'); assert.notEqual(revised.solution.digest, one.solution.digest);
});
