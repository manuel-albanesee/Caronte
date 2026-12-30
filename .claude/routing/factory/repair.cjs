'use strict';
const { check } = require('../../../formal/synthesis/check.cjs');
const { checkReservation, replay } = require('../../../formal/synthesis/reservation-check.cjs');
const { digestOf } = require('../formal/config.cjs');
function repair({ candidates, maxCandidates, maxSolverCalls, timeoutMs = 3000, deadlineMs = 10000, reservation = false }, options = {}) {
  if (!Array.isArray(candidates) || !Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || !Number.isSafeInteger(maxSolverCalls) || maxSolverCalls < 1 || !Number.isSafeInteger(deadlineMs) || deadlineMs < 1) throw Error('Budget non valido');
  const seen = new Set(), examples = [], start = Date.now(); let calls = 0;
  for (const candidate of candidates) {
    if (Date.now() - start >= deadlineMs) return { status: 'deadline', calls, examples };
    if (seen.size >= maxCandidates) return { status: 'candidate-limit', calls, examples };
    const fingerprint = digestOf(candidate);
    if (seen.has(fingerprint)) return { status: 'repeated', calls, examples };
    seen.add(fingerprint);
    if (examples.some(input => reservation ? (() => { const r = replay(input, candidate); return r.actual !== r.expected; })() : (candidate.op === 'lt' ? input.a < input.b : input.a <= input.b) !== (input.a <= input.b))) continue;
    if (calls + 2 > maxSolverCalls) return { status: 'solver-limit', calls, examples };
    const result = (reservation ? checkReservation : check)(candidate, { ...options, timeoutMs }); calls += result.status === 'counterexample' || result.status === 'spurious' ? 2 : 1;
    if (result.status === 'counterexample') { if (!examples.some(x => digestOf(x) === digestOf(result.input))) examples.push(result.input); continue; }
    if (result.status === 'equivalent-in-domain') return { status: 'found-in-domain', candidate, calls, examples, evidence: result };
    return { status: result.status, calls, examples };
  }
  return { status: 'exhausted', calls, examples };
}
module.exports = { repair };
