'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { enumerateBudget, generateCandidates } = require('../formal/synthesis/enumerate.cjs');
const { locateZ3 } = require('../.claude/routing/formal/z3.cjs');
const target = { op: 'le', left: ['consumed', 'quota', 'reserved'], right: ['limit'] };
const samples = [
  { values: { consumed: 3, quota: 4, reserved: 3, limit: 10 }, expected: true },
  { values: { consumed: 3, quota: 4, reserved: 4, limit: 10 }, expected: false },
];
const input = { operators: ['le'], target, samples };
test('real Z3 proves budget guard and order is deterministic', () => {
  const z3 = locateZ3(); assert.ok(z3.file, JSON.stringify(z3));
  const a = enumerateBudget(input); assert.equal(a.status, 'found'); assert.deepEqual(a.candidate, target);
  assert.equal(a.grammar.theory, 'QF_LIA'); assert.ok(a.rejectedSamples > 0); assert.ok(a.checkedSolver > 0);
  assert.deepEqual(enumerateBudget(input), a);
});
test('finite ordering and only sound symmetry normalization', () => {
  const cs = generateCandidates(['eq', 'le'], 5);
  const size = c => 1 + c.left.length + c.right.length;
  const key = c => `${c.op}(${c.left.join('+')},${c.right.join('+')})`;
  for (let i = 1; i < cs.length; i++) assert.ok(size(cs[i-1]) < size(cs[i]) || (size(cs[i-1]) === size(cs[i]) && key(cs[i-1]) < key(cs[i])));
  assert.ok(cs.some(c => c.op === 'le' && c.left.join() === 'quota' && c.right.join() === 'limit'));
  assert.ok(cs.some(c => c.op === 'le' && c.left.join() === 'limit' && c.right.join() === 'quota'));
  assert.equal(cs.filter(c => c.op === 'eq' && [c.left.join(), c.right.join()].sort().join('|') === 'limit|quota').length, 1);
});
test('sample equivalence does not merge candidates; solver rejects false positives', () => {
  const r = enumerateBudget({ ...input, samples: [], maxCandidates: 1000 });
  assert.equal(r.status, 'found'); assert.ok(r.checkedSolver > 1); assert.deepEqual(r.candidate, target);
});
test('exhaustion, budget, invalid input and solver failure are distinct', () => {
  const empty = enumerateBudget({ ...input, operators: [] }); assert.equal(empty.reason, 'space_exhausted'); assert.equal(empty.count, 0);
  const strict = enumerateBudget({ ...input, operators: ['lt'] }); assert.equal(strict.status, 'exhausted');
  const limited = enumerateBudget({ ...input, maxCandidates: 1 }); assert.equal(limited.reason, 'candidate_budget');
  const missing = enumerateBudget(input, { z3: { code: 'FV_Z3_MISSING' } }); assert.equal(missing.status, 'inconclusive');
  assert.throws(() => enumerateBudget({ ...input, target: { ...target, left: ['evil'] } }), /non valida/);
  assert.throws(() => enumerateBudget({ ...input, maxDepth: 3 }), /non valida/);
});

test('real Z3 checks the SMT corpus including the strict boundary counterexample', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { runZ3 } = require('../.claude/routing/formal/z3.cjs');
  const z3 = locateZ3(); assert.ok(z3.file);
  for (const [file, expected] of [['guard-equivalent.smt2', 'unsat'], ['strict-boundary.smt2', 'sat']]) {
    const r = runZ3(z3.file, fs.readFileSync(path.join(__dirname, '../formal/synthesis/corpus', file), 'utf8'), 3000);
    assert.equal(r.status, 0); assert.equal(r.stdout.trim(), expected);
  }
});
