'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProperty } = require('../.claude/routing/factory/refine.cjs');
const { compileRefinement, solveRefinement, checkRefinementSolution } = require('../.claude/routing/factory/obligation-map.cjs');
const { solvePlan } = require('../.claude/routing/formal/planner.cjs');
const { validatePlan } = require('../.claude/routing/formal/plan.cjs');
const v = name => ({ op: 'var', name });
const and = (left, right) => ({ op: 'and', left, right });
const child = p => ({ propertyId: p.id, precondition: p.precondition, conclusion: p.conclusion });
function budgetContract() {
  const context = v('budget_domain');
  // Boolean claims represent contract obligations, not arithmetic semantics.
  const leaves = ['normalizzazione', 'decisione', 'uguaglianza_limite', 'verifica_indipendente', 'integrazione']
    .map(name => createProperty(name, ['budget_domain', name], context, v(name)));
  const parent = createProperty('budget_contract', ['budget_domain', ...leaves.map(p => p.name)], context, leaves.map(p => p.conclusion).reduce(and));
  const properties = [parent, ...leaves];
  const roles = ['generation', 'proof', 'adversarial', 'acceptance'];
  const obligations = properties.flatMap((p, i) => roles.map(role => ({
    requirementId: 'budget', propertyId: p.id, obligationId: `o${i}_${role}`, stageId: `s${i}_${role}`, taskId: `t${i}_${role}`, role,
    profile: role === 'generation' ? 'writer' : 'reviewer',
    ...(role === 'generation' ? { dataDependencies: i > 1 ? [properties[i - 1].id] : [] } : {}),
  })));
  return { planId: 'budget_refinement', revision: 1, maxTasks: 30, properties, obligations,
    rules: [{ kind: 'verification', parentId: parent.id, assumptions: context, conclusion: parent.conclusion, children: leaves.map(child), requiredIds: leaves.map(p => p.id) }] };
}
const manifestOf = c => ({ stages: c.plan.tasks.map(t => ({ id: t.stage, dependsOn: t.dependsOn.map(id => c.plan.tasks.find(x => x.taskId === id).stage), profile: t.allowedProfiles[0] })) });
const options = c => ({ manifest: manifestOf(c), authorizedProfiles: ['writer', 'reviewer'], host: { costs: { writer: 1, reviewer: 1 }, budget: c.plan.tasks.length } });

test('F02.03.01 budget: four stages and equality obligation compiled canonically', () => {
  const input = budgetContract(), c = compileRefinement(input);
  const again = compileRefinement({ ...input, properties: [...input.properties].reverse(), obligations: [...input.obligations].reverse() });
  assert.deepEqual(c, again);
  for (const name of ['normalizzazione', 'decisione', 'uguaglianza_limite', 'verifica_indipendente', 'integrazione']) {
    const p = input.properties.find(x => x.name === name);
    assert.deepEqual(c.mapping.filter(x => x.propertyId === p.id).map(x => x.role).sort(), ['acceptance', 'adversarial', 'generation', 'proof']);
  }
  assert.equal(solveRefinement(c, options(c)).code, 'FV_PLAN_SAT');
});
test('F02.03.02 schedulable DAG without equality proof fails functional coverage', () => {
  const input = budgetContract(), c = compileRefinement(input), equality = input.properties.find(p => p.name === 'uguaglianza_limite');
  const removed = new Set(c.mapping.filter(x => x.propertyId === equality.id).map(x => x.taskId));
  const plan = { ...c.plan, tasks: c.plan.tasks.filter(t => !removed.has(t.taskId)).map(t => ({ ...t, dependsOn: t.dependsOn.filter(id => !removed.has(id)) })) };
  assert.equal(validatePlan(plan, { maxTasks: 30 }).ok, true);
  assert.equal(solvePlan(plan, { costs: { writer: 1, reviewer: 1 }, budget: plan.tasks.length }, { timeoutMs: 3000 }).code, 'FV_PLAN_SAT');
  const bad = structuredClone(input); bad.properties = bad.properties.filter(p => p.id !== equality.id);
  bad.obligations = bad.obligations.filter(o => o.propertyId !== equality.id).map(o => o.role === 'generation' ? { ...o, dataDependencies: o.dataDependencies.filter(id => id !== equality.id) } : o);
  bad.rules[0].children = bad.rules[0].children.filter(x => x.propertyId !== equality.id); bad.rules[0].requiredIds = bad.rules[0].requiredIds.filter(x => x !== equality.id);
  assert.throws(() => compileRefinement(bad), { code: 'FV_COVERAGE' });
});
test('F02.03.03 satisfiable contract with insufficient resources fails planner', () => {
  const c = compileRefinement(budgetContract()), opts = options(c);
  assert.equal(solveRefinement(c, opts).code, 'FV_PLAN_SAT');
  assert.equal(solveRefinement(c, { ...opts, host: { ...opts.host, budget: c.plan.tasks.length - 1 } }).code, 'FV_PLAN_UNSAT');
});
test('F02.03.04 current contract revision binds solution reference', () => {
  const input = budgetContract(), c = compileRefinement(input), opts = options(c);
  const one = solveRefinement(c, opts), same = solveRefinement(compileRefinement({ ...input, properties: [...input.properties].reverse(), obligations: [...input.obligations].reverse() }), opts);
  assert.equal(one.code, 'FV_PLAN_SAT'); assert.deepEqual(one.solution, same.solution);
  assert.deepEqual(checkRefinementSolution(c, one.solution), { ok: true });
  const revised = compileRefinement({ ...input, revision: 2 }), next = solveRefinement(revised, opts);
  assert.equal(next.code, 'FV_PLAN_SAT'); assert.notEqual(one.solution.digest, next.solution.digest);
  assert.deepEqual(checkRefinementSolution(revised, one.solution), { ok: false, code: 'FV_SOLUTION_STALE' });
  assert.deepEqual(checkRefinementSolution(revised, next.solution), { ok: true });
  const forged = structuredClone(next.solution); forged.schedule.witness.t0_generation.start++;
  assert.deepEqual(checkRefinementSolution(revised, forged), { ok: false, code: 'FV_SOLUTION_STALE' });
});
