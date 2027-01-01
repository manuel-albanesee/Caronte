'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { makeIntent, requireIntent } = require('../.claude/routing/factory/domain.cjs');
const { schema, parseIntent } = require('../.claude/routing/factory/intent-schema.cjs');
const raw = () => ({ recipe: 'analysis', version: 1, files: ['a'], expected: 'report', verify: 'a.test.cjs' });
test('intenzioni costruite, congelate e rivalidate', () => {
 const source = raw(), value = makeIntent(source); source.files.push('b'); assert.deepEqual(value.files, ['a']);
 assert.throws(() => value.files.push('c')); assert.throws(() => requireIntent(raw()));
 assert.throws(() => requireIntent(JSON.parse(JSON.stringify(value)))); assert.deepEqual(requireIntent(parseIntent(JSON.stringify(value))), value);
 assert.throws(() => parseIntent('{"recipe":"analysis","recipe":"change"}'));
 assert.throws(() => parseIntent(JSON.stringify({ ...raw(), verified: true })));
 assert.deepEqual(schema().oneOf.map(s => s.properties.recipe.const), ['analysis', 'change']);
});

test('la soluzione valida non equivale a una decisione ammessa', () => {
 const { makeVerifiedPlan, requireVerifiedPlan, makeAdmittedDecision } = require('../.claude/routing/factory/domain.cjs');
 const plan = { schemaVersion: 1, planId: 'p', tasks: [{ taskId: 'a', dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: ['x'] }] };
 const input = { runId: 'r', revision: 1, declaredPlan: plan, effectivePlan: plan, manifest: { stages: ['a'] }, policy: { mode: 'enforce' }, hostConstraints: { costs: { x: 1 }, budget: 2 }, witness: { a: { start: 0, profile: 'x' } }, solverId: 'fixture', checkerVersion: '1', maxTasks: 10 };
 const solution = makeVerifiedPlan(input); input.witness.a.start = 7; assert.equal(solution.schedule.witness.a.start, 0);
 assert.equal(requireVerifiedPlan(solution), solution); assert.throws(() => requireVerifiedPlan(JSON.parse(JSON.stringify(solution))));
 assert.throws(() => makeVerifiedPlan(input), /Testimone non valido/); assert.throws(() => makeAdmittedDecision(solution), { code: 'FV_ADMISSION_UNTRUSTED' });
});

test('corpus separato: errori malformati respinti da entrambi i validatori', () => {
 const result = require('../tools/factory/evaluate-malformed.cjs').evaluate();
 assert.equal(result.cases, 5); assert.equal(result.intentRejected, 5); assert.equal(result.dagRejected, 5);
});
