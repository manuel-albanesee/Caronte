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

// B01 experiment: the reference AST comes from the source-checked specification;
// the candidate translator handles only the separate finite synthesis grammar.
const { buildModel } = require('./b01.cjs');
const { valid } = require('./budget-enumerate.cjs');
const names = ['consumed', 'limit', 'quota', 'reserved'];
function referenceExpr(e) {
  if (e.op === 'var') return `v_${e.name}`;
  if (e.op === 'nat') return String(e.value);
  if (e.op === 'bool') return String(e.value);
  const symbols = { add: '+', lt: '<', le: '<=', eq: '=', and: 'and', implies: '=>' };
  if (!Object.hasOwn(symbols, e.op)) throw Error('Unsupported reference expression');
  return `(${symbols[e.op]} ${referenceExpr(e.left)} ${referenceExpr(e.right)})`;
}
function candidateExpr(c) {
  const term = xs => {
    const vars = xs.map(x => 'v_' + x);
    return xs.length === 1 ? vars[0] : `(+ ${vars.join(' ')})`;
  };
  return `(and (not v_suspended) (${{eq:'=',le:'<=',lt:'<'}[c.op]} ${term(c.left)} ${term(c.right)}))`;
}
function checkBudget(candidate, { timeoutMs = 3000, z3 = locateZ3(), spawn } = {}) {
  if (!valid(candidate, ['eq', 'le', 'lt']) || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) return { status: 'invalid' };
  const spec = buildModel();
  const max = Number.MAX_SAFE_INTEGER;
  // All candidate summands are distinct and nonnegative. Their sum is bounded by
  // the sum of all four variables, ensuring every intermediate JS addition is exact.
  const declarations = names.map(n => `(declare-const v_${n} Int)\n(assert (and (<= 0 v_${n}) (<= v_${n} ${max})))`).join('\n');
  const variables = names.map(n => 'v_' + n).join(' ');
  const formula = `(set-logic QF_LIA)\n${declarations}\n(declare-const v_suspended Bool)\n(assert ${referenceExpr(spec.domain)})\n(assert (<= (+ ${variables}) ${max}))\n(assert (xor ${referenceExpr(spec.admission)} ${candidateExpr(candidate)}))\n(check-sat)\n`;
  const evidence = { formula, candidateDigest: digestOf(candidate), limits: { timeoutMs, memoryMb: 256, maxOutputBytes: 1048576, integerMax: max, sumOfAllMax: max }, verifier: { version: z3.version || null, sha256: z3.sha256 || null }, log: [] };
  if (z3.code || !z3.file) return { status: 'unavailable', code: z3.code || 'FV_Z3_MISSING', ...evidence };
  function invoke(text, phase) {
    const r = runZ3(z3.file, text, timeoutMs, spawn);
    // Never persist arbitrary stderr, paths, or process output.
    const timedOut = r.error?.code === 'ETIMEDOUT' || r.stdout?.trim() === 'timeout';
    let outcome = 'ok';
    if (timedOut) outcome = 'timeout';
    else if (r.error || r.signal || r.status !== 0) outcome = 'process-error';
    evidence.log.push({ phase, outcome, exitStatus: Number.isInteger(r.status) ? r.status : null, signal: r.signal || null });
    return { r, outcome };
  }
  const first = invoke(formula, 'check');
  if (first.outcome !== 'ok') return { status: first.outcome, ...evidence };
  const answer = first.r.stdout?.trim();
  if (answer === 'unsat' || answer === 'unknown') return { status: answer, ...evidence };
  if (answer !== 'sat') return { status: 'malformed', ...evidence };
  const second = invoke(formula + `(get-value (${variables} v_suspended))\n`, 'model');
  if (second.outcome !== 'ok') return { status: second.outcome, ...evidence };
  const re = /^sat\s*\(\(v_consumed (\d+)\)\s*\(v_limit (\d+)\)\s*\(v_quota (\d+)\)\s*\(v_reserved (\d+)\)\s*\(v_suspended (true|false)\)\)\s*$/;
  const match = re.exec(second.r.stdout || '');
  if (!match) return { status: 'malformed', ...evidence };
  const input = Object.fromEntries(names.map((n, i) => [n, Number(match[i + 1])])); input.suspended = match[5] === 'true';
  if (names.some(n => !Number.isSafeInteger(input[n]) || input[n] < 0) || names.reduce((s,n) => s + BigInt(input[n]), 0n) > BigInt(max)) return { status: 'malformed', ...evidence };
  const sum = xs => xs.reduce((s,n) => s + input[n], 0);
  const expected = !input.suspended && input.consumed + input.reserved + input.quota <= input.limit;
  const a = sum(candidate.left), b = sum(candidate.right);
  let comparison = a === b;
  if (candidate.op === 'le') comparison = a <= b;
  else if (candidate.op === 'lt') comparison = a < b;
  const actual = !input.suspended && comparison;
  if (actual === expected) return { status: 'malformed', ...evidence };
  return { status: 'sat', input, expected, actual, model: second.r.stdout, ...evidence };
}
module.exports.checkBudget = checkBudget;
