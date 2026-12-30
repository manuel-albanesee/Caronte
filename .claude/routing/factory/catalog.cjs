'use strict';
const catalog = Object.freeze([
  Object.freeze({ id: 'interval-v1', version: 1, language: 'comparison-v1', domain: 'interval', operators: ['le'], cost: 1, verifier: 'z3', limits: { depth: 1 } }),
  Object.freeze({ id: 'reservation-v1', version: 1, language: 'comparison-v1', domain: 'reservation', operators: ['le'], cost: 1, verifier: 'z3', limits: { depth: 1 } }),
]);
function selectStrategies({ domain, allowedIds, proposedIds }) {
  if (!Array.isArray(allowedIds)) throw Error('Policy catalogo mancante');
  const proposed = proposedIds == null ? null : new Set(proposedIds);
  return catalog.filter(s => s.domain === domain && allowedIds.includes(s.id) && (!proposed || proposed.has(s.id)))
    .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id, 'en')).map(s => structuredClone(s));
}
module.exports = { selectStrategies };
