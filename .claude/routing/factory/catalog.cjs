'use strict';
// StrategyV1 is local authority. Retrieval may only narrow this fixed catalog.
const raw = [
  { id: 'interval-v1', version: 1, language: 'integer-guard-v1', domain: 'interval', operators: ['and', 'le'], cost: 1, verifier: 'z3-integer-v1', limits: { depth: 2, maxNodes: 7 }, preconditions: ['safe-integers', 'ordered-bounds'] },
  { id: 'reservation-z-v1', version: 1, language: 'integer-guard-v1', domain: 'reservation', operators: ['active', 'add', 'and', 'le'], cost: 1, verifier: 'z3-integer-v1', limits: { depth: 3, maxNodes: 9 }, preconditions: ['natural-safe-integers', 'safe-sums', 'boolean-active'] },
  { id: 'reservation-alt-v1', version: 1, language: 'integer-guard-v1', domain: 'reservation', operators: ['active', 'add', 'and', 'le'], cost: 2, verifier: 'z3-integer-v1', limits: { depth: 3, maxNodes: 9 }, preconditions: ['natural-safe-integers', 'safe-sums', 'boolean-active'] },
  { id: 'reservation-v1', version: 1, language: 'integer-guard-v1', domain: 'reservation', operators: ['active', 'add', 'and', 'le'], cost: 1, verifier: 'z3-integer-v1', limits: { depth: 3, maxNodes: 9 }, preconditions: ['natural-safe-integers', 'safe-sums', 'boolean-active'] },
];
const expected = {
  interval: { operators: ['and', 'le'], preconditions: ['safe-integers', 'ordered-bounds'] },
  reservation: { operators: ['active', 'add', 'and', 'le'], preconditions: ['natural-safe-integers', 'safe-sums', 'boolean-active'] },
};
const keys = (x, names) => x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join(',') === names.slice().sort().join(',');
function validateStrategy(s) {
  if (!keys(s, ['id','version','language','domain','operators','cost','verifier','limits','preconditions']) || !Object.hasOwn(expected, s.domain) || !((s.domain === 'interval' && s.id === 'interval-v1') || (s.domain === 'reservation' && ['reservation-v1','reservation-z-v1','reservation-alt-v1'].includes(s.id))) || s.version !== 1 || s.language !== 'integer-guard-v1' || s.verifier !== 'z3-integer-v1' || !Number.isSafeInteger(s.cost) || s.cost < 0 || !keys(s.limits, ['depth','maxNodes']) || !Number.isSafeInteger(s.limits.depth) || s.limits.depth < 1 || s.limits.depth > 8 || !Number.isSafeInteger(s.limits.maxNodes) || s.limits.maxNodes < 1 || s.limits.maxNodes > 64 || JSON.stringify(s.operators) !== JSON.stringify(expected[s.domain].operators) || JSON.stringify(s.preconditions) !== JSON.stringify(expected[s.domain].preconditions)) throw Error('StrategyV1 non valida');
  return true;
}
raw.forEach(validateStrategy);
const catalog = Object.freeze(raw.map(s => Object.freeze({ ...s, operators: Object.freeze(s.operators), preconditions: Object.freeze(s.preconditions), limits: Object.freeze(s.limits) })));
function evaluateStrategy(id, input) {
  const safe = Number.isSafeInteger;
  if (id === 'interval-v1') {
    if (!keys(input, ['value','lower','upper']) || ![input.value,input.lower,input.upper].every(safe) || input.lower > input.upper) throw Error('Dominio intervallo non valido');
    return input.lower <= input.value && input.value <= input.upper;
  }
  if (id === 'reservation-v1' || id === 'reservation-alt-v1' || id === 'reservation-z-v1') {
    if (!keys(input, ['consumed','reserved','quota','limit','active']) || ![input.consumed,input.reserved,input.quota,input.limit].every(x => safe(x) && x >= 0) || typeof input.active !== 'boolean') throw Error('Dominio prenotazione non valido');
    const sum = BigInt(input.consumed) + BigInt(input.reserved) + BigInt(input.quota);
    if (sum > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Somma fuori dominio');
    return input.active && sum <= BigInt(input.limit);
  }
  throw Error('Strategia sconosciuta');
}
function selectWithReceipt({ domain, allowedIds, proposedIds }) {
  if (!Object.hasOwn(expected, domain) || !Array.isArray(allowedIds) || allowedIds.some(x => typeof x !== 'string')) throw Error('Dominio o policy catalogo non validi');
  if (proposedIds != null && (!Array.isArray(proposedIds) || proposedIds.length > 1000 || proposedIds.some(x => typeof x !== 'string' || x.length > 80))) throw Error('Suggerimenti FSR non validi');
  const proposed = proposedIds == null ? null : new Set(proposedIds);
  const strategies = catalog.filter(s => s.domain === domain && allowedIds.includes(s.id) && (!proposed || proposed.has(s.id)))
    .sort((a,b) => a.cost - b.cost || Number(a.id > b.id) - Number(a.id < b.id)).map(s => structuredClone(s));
  return { source: proposed === null ? 'local-scan' : 'fsr-suggestions', effectiveIds: strategies.map(s => s.id), strategies };
}
function selectStrategies(options) { return selectWithReceipt(options).strategies; }
module.exports = { validateStrategy, evaluateStrategy, selectStrategies, selectWithReceipt, catalog };
