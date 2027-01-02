'use strict';
// Solo diagnosi su etichette e file non attestati. Non autorizza né applica patch.
const {compare, STATES} = require('./evidence.cjs');
const {compose} = require('../../.claude/routing/formal/contracts.cjs');
const POSITIVE = new Set(['rechecked-proof','solver-result','bounded-check','test']);
const text = value => typeof value === 'string' && value.trim().length > 0;
function validateRequirements(requirements) {
  if (!Array.isArray(requirements) || !requirements.length) throw Error('Requisiti mancanti');
  const properties = new Set();
  for (const p of requirements) {
    if (!p || !text(p.property) || properties.has(p.property) || !Array.isArray(p.obligations) || !p.obligations.length) throw Error('Proprietà non valida');
    properties.add(p.property);
    const ids = new Set();
    for (const o of p.obligations) {
      if (!o || !text(o.id) || ids.has(o.id) || !Array.isArray(o.compatible) || !o.compatible.length || o.compatible.some(v => !v || !POSITIVE.has(v.state) || !text(v.verifier))) throw Error('Obbligo non valido');
      ids.add(o.id);
    }
  }
}
function diagnose({ requirements, entries, current, historical } = {}) {
  try { validateRequirements(requirements); } catch { return { allowed:false, code:'FV_RELEASE_INVALID_REQUIREMENTS', properties:[] }; }
  if (!Array.isArray(entries)) return { allowed:false, code:'FV_RELEASE_INVALID_EVIDENCE', properties:[] };
  const rows = requirements.map(p => {
    const relevant = entries.filter(e => e?.evidence?.property === p.property);
    const problems = [];
    if (relevant.some(e => e.evidence.state === 'refuted')) problems.push('refuted');
    if (relevant.some(e => e.evidence.state === 'inconclusive' || !STATES.includes(e.evidence.state))) problems.push('inconclusive');
    const obligations = p.obligations.map(o => {
      const candidates = relevant.filter(e => e.obligation === o.id);
      const compatible = candidates.filter(e => o.compatible.some(v => e.evidence.state === v.state && e.evidence.verifier === v.verifier));
      const fresh = compatible.some(e => compare(e.evidence, current || {}));
      return {id:o.id, status:fresh ? 'diagnostic-match' : 'missing-or-stale'};
    });
    if (obligations.some(o => o.status !== 'diagnostic-match')) problems.push('missing-or-stale');
    return {property:p.property, obligations, problems};
  });
  // Enforce denies even if all supplied metadata happens to match. It also retains
  // historical denial. Caller-provided historical values are not trusted evidence.
  const decision = compose(historical, 'deny', 'enforce');
  return { allowed:false, code:'FV_RELEASE_UNATTESTED', historicalDiagnostic:decision.final,
    properties:rows, referencesAttested:false, effectsChecked:false };
}
module.exports = { diagnose, diagnoseInventory: require('./release-inventory.cjs').diagnoseInventory };
