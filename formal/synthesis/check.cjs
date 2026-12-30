'use strict';
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const { digestOf } = require('../../.claude/routing/formal/config.cjs');
const ops = { lt: '<', le: '<=' };
function check(candidate, { limit = 10, timeoutMs = 3000, z3 = locateZ3(), spawn } = {}) {
  if (!candidate || Object.keys(candidate).join(',') !== 'op' || !Object.hasOwn(ops, candidate.op) || !Number.isSafeInteger(limit) || limit < 0 || limit > 1000000) throw Error('Candidato o dominio non valido');
  if (z3.code || !z3.file) return { status: 'unavailable', code: z3.code || 'FV_Z3_MISSING' };
  const formula = `(declare-const a Int)\n(declare-const b Int)\n(assert (and (>= a 0) (<= a ${limit}) (>= b 0) (<= b ${limit})))\n(assert (xor (<= a b) (${ops[candidate.op]} a b)))\n(check-sat)\n`;
  const result = runZ3(z3.file, formula, timeoutMs, spawn);
  const evidence = { formula, candidateDigest: digestOf(candidate), limit, verifier: { version: z3.version, sha256: z3.sha256 } };
  if (result.error?.code === 'ETIMEDOUT') return { status: 'timeout', ...evidence };
  if (result.error || result.signal || result.status !== 0) return { status: 'error', ...evidence };
  const answer = result.stdout.trim();
  if (answer === 'unsat') return { status: 'equivalent-in-domain', ...evidence };
  if (answer === 'unknown') return { status: 'unknown', ...evidence };
  if (answer !== 'sat') return { status: 'malformed', ...evidence };
  const model = runZ3(z3.file, formula + '(get-value (a b))\n', timeoutMs, spawn);
  if (model.error || model.signal || model.status !== 0) return { status: 'inconclusive', ...evidence };
  const match = /^sat\s*\(\(a (\d+)\)\s*\(b (\d+)\)\)\s*$/.exec(model.stdout);
  if (!match) return { status: 'malformed', ...evidence };
  const a = Number(match[1]), b = Number(match[2]);
  if (![a, b].every(x => Number.isSafeInteger(x) && x >= 0 && x <= limit) || (a <= b) === (candidate.op === 'lt' ? a < b : a <= b)) return { status: 'spurious', ...evidence };
  return { status: 'counterexample', input: { a, b }, ...evidence };
}
module.exports = { check };
