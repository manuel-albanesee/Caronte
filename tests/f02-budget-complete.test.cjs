'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compileVerified } = require('../.claude/routing/factory/obligation-map.cjs');
const { solvePlan } = require('../.claude/routing/formal/planner.cjs');
const v = name => ({ op: 'var', name });
const and = (left, right) => ({ op: 'and', left, right });
const names = ['normalizzazione', 'decisione', 'verifica', 'integrazione'];
const make = () => {
  const assumptions = v('dominio'), props = names.map(name => v(name));
  const parent = props.reduce(and);
  return { planId: 'budget', revision: 1, maxTasks: 10,
    obligations: names.map((name, i) => ({ requirementId: 'budget', propertyId: 'ammissione', obligationId: name, stageId: name, taskId: name, role: ['generation', 'generation', 'proof', 'acceptance'][i], profile: 'reviewer', dependsOn: i ? [names[i - 1]] : [] })),
    rules: [{ kind: 'transition', parentId: 'root', assumptions, parent, requiredIds: names, children: names.map((id, i) => ({ id, precondition: assumptions, conclusion: props[i] })) }] };
};
test('budget: copertura, piano schedulabile e revisione', () => {
  const input = make(), compiled = compileVerified(input);
  assert.equal(compiled.plan.tasks.length, 4);
  const solver = (budget) => solvePlan(compiled.plan, { costs: { reviewer: 1 }, budget }, { timeoutMs: 3000 });
  assert.equal(solver(4).code, 'FV_PLAN_SAT');
  assert.equal(solver(3).code, 'FV_PLAN_UNSAT');
  assert.notEqual(compileVerified({ ...input, revision: 2 }).digest, compiled.digest);
});
test('budget: foglia mancante, ipotesi incompatibili e giustificazione ciclica negano', () => {
  const missing = make(); missing.rules[0].children.pop();
  assert.throws(() => compileVerified(missing), { code: 'FV_COVERAGE' });
  const incompatible = make(); incompatible.rules[0].children[0].precondition = { op: 'not', arg: incompatible.rules[0].assumptions };
  assert.throws(() => compileVerified(incompatible), { code: 'FV_PRECONDITIONS' });
  const cyclic = make(); cyclic.rules[0].requiredIds = ['root'];
  assert.throws(() => compileVerified(cyclic), { code: 'FV_COVERAGE' });
});
