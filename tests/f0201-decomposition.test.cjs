'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProperty, verifyDecomposition } = require('../.claude/routing/factory/refine.cjs');
const v = name => ({ op: 'var', name });
const and = (left, right) => ({ op: 'and', left, right });
const not = arg => ({ op: 'not', arg });
function fixture(kind = 'guard', bPre = v('context')) {
  const context = v('context'), p = v('p'), q = v('q');
  const parent = createProperty('parent', ['p', 'q', 'context'], context, and(p, q));
  const a = createProperty('a', ['p', 'context'], context, p);
  const b = createProperty('b', ['q', 'context', ...(bPre.op === 'and' ? ['p'] : [])], bPre, q);
  const properties = [parent, a, b];
  const assignments = properties.flatMap((x, i) => [{ propertyId: x.id, role: 'producer', taskId: `produce${i}` }, { propertyId: x.id, role: 'verifier', taskId: `verify${i}` }]);
  const child = x => ({ propertyId: x.id, precondition: x.precondition, conclusion: x.conclusion });
  return { properties, assignments, rules: [{ kind, parentId: parent.id, assumptions: context, conclusion: parent.conclusion, requiredIds: [a.id, b.id], children: [child(a), child(b)] }] };
}
test('identity binds canonical formula and observables and freezes nested data', () => {
  const p = createProperty('p', ['b', 'a'], v('a'), v('b'));
  assert.equal(p.id, createProperty('p', ['a', 'b'], v('a'), v('b')).id);
  assert.notEqual(p.id, createProperty('p', ['a', 'b'], v('a'), not(v('b'))).id);
  assert.throws(() => { p.conclusion.name = 'a'; });
  assert.throws(() => createProperty('p', ['a'], v('a'), v('b')), /Variabile/);
  const f = fixture(); f.properties[0] = { ...f.properties[0], conclusion: v('p') };
  assert.equal(verifyDecomposition(f).code, 'FV_PROPERTY_ID');
});
test('four rule categories prove coverage with real solver; removing a necessary child fails', () => {
  for (const kind of ['guard', 'transition', 'persistence', 'verification']) {
    const f = fixture(kind); assert.deepEqual(verifyDecomposition(f), { ok: true });
    const rule = f.rules[0]; rule.children.pop(); rule.requiredIds.pop();
    assert.equal(verifyDecomposition(f).code, 'FV_COVERAGE');
  }
});
test('incompatible and insufficient preconditions cannot compose', () => {
  assert.equal(verifyDecomposition(fixture('guard', not(v('context')))).code, 'FV_PRECONDITIONS');
  assert.equal(verifyDecomposition(fixture('guard', and(v('context'), v('p')))).code, 'FV_PRECONDITIONS');
});
test('reject cycles, missing or identical producer and verifier, and substituted claims', () => {
  const f = fixture();
  f.rules.push({ ...f.rules[0], parentId: f.properties[1].id, children: [{ propertyId: f.properties[0].id }] });
  assert.equal(verifyDecomposition(f).code, 'FV_CYCLE'); f.rules.pop();
  const verifier = f.assignments.pop(); assert.equal(verifyDecomposition(f).code, 'FV_MISSING_ACTOR');
  f.assignments.push({ ...verifier, taskId: f.assignments.at(-1).taskId }); assert.equal(verifyDecomposition(f).code, 'FV_MISSING_ACTOR');
  f.assignments.pop(); f.assignments.push(verifier); f.rules[0].children[0].conclusion = v('q');
  assert.equal(verifyDecomposition(f).code, 'FV_PROPERTY_BINDING');
});
test('solver absence cannot produce a positive result', () => {
  assert.equal(verifyDecomposition(fixture(), { z3: { code: 'FV_Z3_MISSING' } }).code, 'FV_Z3_MISSING');
});
test('exported implication includes shared assumptions and every child claim', () => {
  const { makeImplicationCondition } = require('../.claude/routing/factory/refine.cjs');
  const rule = fixture().rules[0];
  const c = makeImplicationCondition({ parent: rule.conclusion, assumptions: rule.assumptions, children: rule.children });
  assert.deepEqual(c.variables, ['context', 'p', 'q']);
  assert.deepEqual(c.premises, ['v_context', 'v_context', 'v_context', 'v_p', 'v_q']);
  assert.equal(c.negatedConclusion, '(not (and v_p v_q))');
});
