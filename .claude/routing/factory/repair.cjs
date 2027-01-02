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
    if (examples.some(input => {
      if (reservation) { const r = replay(input, candidate); return r.actual !== r.expected; }
      const actual = candidate.op === 'lt' ? input.a < input.b : input.a <= input.b;
      return actual !== (input.a <= input.b);
    })) continue;
    if (calls + 2 > maxSolverCalls) return { status: 'solver-limit', calls, examples };
    const result = (reservation ? checkReservation : check)(candidate, { ...options, timeoutMs }); calls += result.status === 'counterexample' || result.status === 'spurious' ? 2 : 1;
    if (result.status === 'counterexample') { if (!examples.some(x => digestOf(x) === digestOf(result.input))) examples.push(result.input); continue; }
    if (result.status === 'equivalent-in-domain') return { status: 'found-in-domain', candidate, calls, examples, evidence: result };
    return { status: result.status, calls, examples };
  }
  return { status: 'exhausted', calls, examples };
}
module.exports = { repair };

// Experimental B01 controller. Responses are inert data, never executable code or a provider.
// This does not integrate with production admission or the M03 ledger.
function cegis({ candidates, limits, mode = 'deterministic' }, { z3, spawn = require('node:child_process').spawnSync } = {}) {
  const { checkBudget } = require('../../../formal/synthesis/check.cjs');
  const { valid } = require('../../../formal/synthesis/budget-enumerate.cjs');
  const { createReplayStore } = require('../../../formal/synthesis/replay.cjs');
  const { performance } = require('node:perf_hooks');
  if (!Array.isArray(candidates) || !['deterministic','simulated'].includes(mode) || !limits || !['candidates','solverCalls','tokens','timeMs'].every(k => Number.isSafeInteger(limits[k]) && limits[k] >= 0)) throw Error('Budget non valido');
  const start = performance.now(), used = {candidates:0, solverCalls:0, tokens:0}, seen = new Set(), store = createReplayStore();
  let best = null, blocked = null;
  const finish = (status, extra = {}) => ({status, used:{...used}, examples:store.regressions(), bestDiagnostic:best, productionAllowed:false, ...extra});
  const elapsed = () => performance.now() - start;
  const evaluate = (c, e) => { const sum = xs => xs.reduce((a,n)=>a + e[n],0); const a=sum(c.left), b=sum(c.right); if (e.suspended) return false; if (c.op === 'le') return a <= b; if (c.op === 'lt') return a < b; return a === b; };
  for (const raw of candidates) {
    if (elapsed() >= limits.timeMs) return finish('time-limit');
    if (used.candidates >= limits.candidates) return finish('candidate-limit');
    // JSON bytes conservatively bound tokens for the simulated exchange; no real token billing is claimed.
    let encoded;
    try { encoded = JSON.stringify(raw); } catch { return finish('invalid-response'); }
    if (typeof encoded !== 'string' || Buffer.byteLength(encoded) > 4096) return finish('invalid-response');
    const charge = mode === 'simulated' ? Buffer.byteLength(encoded) + Buffer.byteLength(JSON.stringify(store.regressions())) : 0;
    if (charge > limits.tokens - used.tokens) return finish('token-limit');
    used.tokens += charge; used.candidates++;
    let candidate;
    try { candidate = JSON.parse(encoded); } catch { return finish('invalid-response'); }
    if (!valid(candidate,['eq','le','lt'])) return finish('invalid-response');
    const fingerprint = digestOf(candidate);
    if (seen.has(fingerprint)) return finish('repeated');
    seen.add(fingerprint);
    const examples = store.regressions();
    const score = examples.filter(e => evaluate(candidate,e.input) === e.expected).length;
    if (!best || score > best.score) best = {candidate, score, total:examples.length, diagnosticOnly:true};
    if (score !== examples.length) continue;
    if (used.solverCalls >= limits.solverCalls) return finish('solver-limit');
    const guardedSpawn = (file,args,opts) => {
      const remaining = Math.floor(limits.timeMs - elapsed());
      if (remaining <= 0) { blocked = 'time-limit'; return {error:{code:'ETIMEDOUT'},status:null,stdout:''}; }
      if (used.solverCalls >= limits.solverCalls) { blocked = 'solver-limit'; return {error:{code:'LIMIT'},status:null,stdout:''}; }
      used.solverCalls++;
      return spawn(file,args,{...opts,timeout:Math.min(opts.timeout,remaining)});
    };
    const remaining = Math.floor(limits.timeMs - elapsed());
    if (remaining <= 0) return finish('time-limit');
    const result = checkBudget(candidate,{z3,timeoutMs:Math.min(30000,remaining),spawn:guardedSpawn});
    if (blocked) return finish(blocked);
    if (elapsed() >= limits.timeMs) return finish('time-limit');
    if (result.status === 'unsat') return finish('proved-in-b01-domain',{candidate, verifier:result.verifier});
    if (result.status !== 'sat') return finish(result.status);
    const artifact = {sha256:fingerprint,run: input => evaluate(candidate,input)};
    const replayed = store.ingest(result.model,artifact);
    if (replayed.status !== 'counterexample') return finish('spurious');
  }
  return finish('exhausted');
}

// Fail closed: without a certified dependency graph a code change invalidates every
// supplied reference for either change, including proofs, runtime checks, regressions and receipts.
function invalidateEvidence({ kind, references }) {
  if (!['proof','code'].includes(kind) || !Array.isArray(references) || references.some(r => !r || typeof r.id !== 'string' || !r.id || !['proof','code','runtime','regression','receipt'].includes(r.type)) || new Set(references.map(r=>r.id)).size !== references.length) throw Error('Invalid evidence inventory');
  return { kind, invalidated: references.map(r=>r.id), action:'reverification-required', mutationPerformed:false, productionAllowed:false };
}
module.exports.cegis = cegis;
module.exports.invalidateEvidence = invalidateEvidence;
