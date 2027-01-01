'use strict';
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const ID = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const OPS = { le: '<=', lt: '<', ge: '>=', gt: '>', eq: '=' };
function validateCandidate(candidate, variables, operators) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || Object.keys(candidate).sort().join(',') !== 'left,op,right' || !Object.hasOwn(OPS, candidate.op) || !operators.includes(candidate.op) || !variables.includes(candidate.left) || !variables.includes(candidate.right)) throw Error('Candidato non valido');
  return candidate;
}
function evaluate(c, values) {
  const a = values[c.left], b = values[c.right];
  return { le: () => a <= b, lt: () => a < b, ge: () => a >= b, gt: () => a > b, eq: () => a === b }[c.op]();
}
function enumerate({ variables, operators, samples, target, maxCandidates = 1000 }, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!Array.isArray(variables) || !variables.length || variables.length > 10 || variables.some(x => typeof x !== 'string' || !ID.test(x)) || new Set(variables).size !== variables.length || !Array.isArray(operators) || operators.some(x => !Object.hasOwn(OPS, x)) || !Array.isArray(samples) || !Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 10000) throw Error('Grammatica non valida');
  validateCandidate(target, variables, Object.keys(OPS));
  for (const sample of samples) if (!sample || typeof sample.expected !== 'boolean' || variables.some(x => !Number.isSafeInteger(sample.values?.[x]) || sample.values[x] < 0)) throw Error('Campione non valido');
  if (z3.code || !z3.file) return { status: 'inconclusive', code: z3.code || 'FV_Z3_MISSING', count: 0 };
  const candidates = [];
  for (const op of [...new Set(operators)].sort()) for (const left of [...variables].sort()) for (const right of [...variables].sort()) {
    if (op === 'eq' && left > right) continue;
    candidates.push({ op, left, right });
  }
  let count = 0;
  const formula = c => `(${OPS[c.op]} v_${c.left} v_${c.right})`;
  for (const candidate of candidates) {
    if (count === maxCandidates) return { status: 'limit', count, maxCandidates };
    count++;
    if (samples.some(s => evaluate(candidate, s.values) !== s.expected)) continue;
    const declarations = variables.map(x => `(declare-const v_${x} Int)\n(assert (>= v_${x} 0))`).join('\n');
    const result = runZ3(z3.file, `${declarations}\n(assert (xor ${formula(candidate)} ${formula(target)}))\n(check-sat)\n`, timeoutMs);
    if (result.error || result.signal || result.status !== 0 || !['sat', 'unsat'].includes(result.stdout.trim())) return { status: 'inconclusive', count, maxCandidates };
    if (result.stdout.trim() === 'unsat') return { status: 'found', candidate, count, maxCandidates, verifier: { version: z3.version, sha256: z3.sha256 }, grammar: { variables: [...variables].sort(), operators: [...new Set(operators)].sort(), depth: 1 } };
  }
  return { status: 'exhausted', count, maxCandidates };
}
module.exports = { enumerate, validateCandidate, ...require('./budget-enumerate.cjs') };
