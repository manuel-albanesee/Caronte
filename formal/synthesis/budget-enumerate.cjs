'use strict';
// Finite grammar: nonempty subsets of the four authorized natural quantities.
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const NAMES = Object.freeze(['consumed', 'limit', 'quota', 'reserved']);
const OPS = Object.freeze({ eq: '=', le: '<=', lt: '<' });
const cmp = (a, b) => Number(a > b) - Number(a < b);
function term(t) {
  return Array.isArray(t) && t.length > 0 && t.length <= NAMES.length && t.every((v, i) => NAMES.includes(v) && (!i || t[i - 1] < v));
}
function valid(c, operators) {
  return c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).sort().join(',') === 'left,op,right' && operators.includes(c.op) && term(c.left) && term(c.right);
}
const key = c => `${c.op}(${c.left.join('+')},${c.right.join('+')})`;
const size = c => 1 + c.left.length + c.right.length;
function generateCandidates(operators, maxSize) {
  const terms = [];
  for (let mask = 1; mask < 16; mask++) terms.push(NAMES.filter((_, i) => mask & (1 << i)));
  const out = [];
  for (const op of operators) for (const left of terms) for (const right of terms) {
    // Equality is symmetric. Sorting each sum is valid by commutativity.
    if (op === 'eq' && cmp(left.join('+'), right.join('+')) > 0) continue;
    const c = { op, left, right };
    if (size(c) <= maxSize) out.push(c);
  }
  return out.sort((a, b) => size(a) - size(b) || cmp(key(a), key(b)));
}
function verifyCandidate(candidate, target, operators, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!valid(candidate, operators) || !valid(target, Object.keys(OPS))) return { status: 'invalid' };
  if (z3.code || !z3.file) return { status: 'inconclusive', reason: z3.code || 'FV_Z3_MISSING' };
  const sum = xs => {
    const variables = xs.map(n => `v_${n}`);
    return xs.length === 1 ? variables[0] : `(+ ${variables.join(' ')})`;
  };
  const formula = c => `(${OPS[c.op]} ${sum(c.left)} ${sum(c.right)})`;
  const declarations = NAMES.map(n => `(declare-const v_${n} Int)\n(assert (>= v_${n} 0))`).join('\n');
  const r = runZ3(z3.file, `(set-logic QF_LIA)\n${declarations}\n(assert (xor ${formula(candidate)} ${formula(target)}))\n(check-sat)\n`, timeoutMs);
  if (r.error || r.signal || r.status !== 0 || !['sat', 'unsat'].includes(r.stdout.trim())) return { status: 'inconclusive', reason: 'solver_failure' };
  return { status: r.stdout.trim() === 'unsat' ? 'proved' : 'rejected' };
}
function enumerateBudget({ operators, target, samples, maxSize = 9, maxDepth = 2, maxCandidates = 1000 }, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!Array.isArray(operators) || operators.some(x => !Object.hasOwn(OPS, x)) || new Set(operators).size !== operators.length || !Number.isSafeInteger(maxSize) || maxSize < 3 || maxSize > 9 || maxDepth !== 2 || !Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 10000 || !Array.isArray(samples) || !valid(target, Object.keys(OPS))) throw Error('Grammatica non valida');
  for (const s of samples) if (!s || typeof s.expected !== 'boolean' || !s.values || NAMES.some(n => !Number.isSafeInteger(s.values[n]) || s.values[n] < 0)) throw Error('Campione non valido');
  const grammar = { theory: 'QF_LIA', domain: 'natural', variables: [...NAMES], operators: [...operators].sort(cmp), maxDepth, maxSize, size: 'comparison node plus quantity occurrences', normalization: 'sorted distinct summands; equality operands ordered' };
  const candidates = generateCandidates(grammar.operators, maxSize);
  let count = 0, rejectedSamples = 0, checkedSolver = 0;
  const result = (status, reason, extra = {}) => ({ status, reason, grammar, count, maxCandidates, spaceSize: candidates.length, rejectedSamples, checkedSolver, ...extra });
  if (!candidates.length) return result('exhausted', 'space_exhausted');
  if (z3.code || !z3.file) return result('inconclusive', z3.code || 'FV_Z3_MISSING');
  const value = (xs, v) => xs.reduce((sum, n) => sum + BigInt(v[n]), 0n);
  const evaluate = (c, v) => {
    const a = value(c.left, v), b = value(c.right, v);
    if (c.op === 'eq') return a === b;
    if (c.op === 'le') return a <= b;
    return a < b;
  };
  for (const candidate of candidates) {
    if (count === maxCandidates) return result('limit', 'candidate_budget');
    count++;
    if (samples.some(s => evaluate(candidate, s.values) !== s.expected)) { rejectedSamples++; continue; }
    checkedSolver++;
    const verification = verifyCandidate(candidate, target, grammar.operators, { z3, timeoutMs });
    if (verification.status === 'inconclusive' || verification.status === 'invalid') return result('inconclusive', 'solver_failure');
    if (verification.status === 'proved') return result('found', 'proved_equivalent', { candidate, verifier: { version: z3.version, sha256: z3.sha256 } });
  }
  return result('exhausted', 'space_exhausted');
}
module.exports = { enumerateBudget, generateCandidates, valid, verifyCandidate };
