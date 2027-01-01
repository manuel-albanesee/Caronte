'use strict';
// Isolated simulation only: no provider SDK, routing or retrieval integration.
const { enumerateBudget, valid, verifyCandidate } = require('./budget-enumerate.cjs');
const NAMES = ['consumed', 'limit', 'quota', 'reserved'];
function publicPayload(input, counterexample) {
  // Copy only the public grammar and target; never forward caller objects or extra fields.
  const target = { op: input.target.op, left: [...input.target.left], right: [...input.target.right] };
  const operators = [...input.operators];
  if (!valid(target, ['eq', 'le', 'lt']) || operators.some(op => !['eq', 'le', 'lt'].includes(op))) throw Error('Specifica pubblica non valida');
  let ce = null;
  if (counterexample != null) {
    if (typeof counterexample.expected !== 'boolean' || !counterexample.values || NAMES.some(n => !Number.isSafeInteger(counterexample.values[n]) || counterexample.values[n] < 0)) throw Error('Controesempio non valido');
    ce = { values: Object.fromEntries(NAMES.map(n => [n, counterexample.values[n]])), expected: counterexample.expected };
  }
  return { spec: { theory: 'QF_LIA', domain: 'natural', target, maxSize: input.maxSize ?? 9, maxDepth: input.maxDepth ?? 2 }, operators, counterexample: ce };
}
function propose(input, { allowLLM = false, profile = 'zero', provider, counterexample = null, z3, timeoutMs } = {}) {
  if (!['zero', 'simulated'].includes(profile)) throw Error('Profilo non valido');
  // Isolate both verification contract and local search from the simulated callback.
  const localInput = structuredClone(input);
  const payload = publicPayload(localInput, counterexample);
  const local = enumerateBudget(localInput, { z3, timeoutMs });
  const calls = { provider: 0, routing: 0, retrieval: 0 };
  const finish = (status, extra = {}) => ({ status, local, calls, nativePath: 'unobserved', ...extra });
  if (local.status === 'found') return finish('found', { candidate: local.candidate, source: 'local' });
  if (profile === 'zero' || !allowLLM || !['limit', 'exhausted'].includes(local.status)) return finish('no_proposal');
  if (typeof provider !== 'function') return finish('provider_unavailable');
  calls.provider++;
  let response;
  try { response = provider(structuredClone(payload)); } catch { return finish('provider_error'); }
  // The response must be the AST itself. Contract fields and wrappers are forbidden.
  if (!valid(response, localInput.operators) || 1 + response.left.length + response.right.length > (localInput.maxSize ?? 9)) return finish('invalid_response');
  const candidate = structuredClone(response);
  const verification = verifyCandidate(candidate, localInput.target, localInput.operators, { z3, timeoutMs });
  if (verification.status !== 'proved') return finish(verification.status === 'rejected' ? 'rejected' : 'inconclusive');
  return finish('found', { candidate, source: 'simulated', verification });
}
module.exports = { propose };
