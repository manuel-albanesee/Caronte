'use strict';
// Solo simulazione locale: non espone pubblicazione sul catalogo operativo.
const { evaluateStrategy, catalog } = require('../../../.claude/routing/factory/catalog.cjs');
const { invalidate } = require('../../../.claude/routing/factory/invalidate.cjs');
function candidate() {
 const source = catalog.find(s => s.id === 'interval-v1');
 return { id: 'interval-candidate-v1', version: 1, sourceId: source.id, hypothesis: ['safe-integers', 'ordered-bounds'], provenance: 'tests/f0301-catalog.test.cjs: reservation and interval boundaries and invalid domains' };
}
function simulate() {
 let withdrawn = false;
 const graph = [{ id:'strategy', dependsOn:[] }, { id:'reused-task', dependsOn:['strategy'] }, { id:'reused-proof', dependsOn:['reused-task'] }];
 return {
  evaluate(input, version) { if (withdrawn || version !== 1) throw Error('Strategia ritirata o versione incompatibile'); return evaluateStrategy('interval-v1', input); },
  withdraw() { withdrawn = true; return invalidate(graph, ['strategy']); },
 };
}
// Nessun parametro può impersonare un'approvazione host.
function publication() { return { allowed: false, code: 'FV_STRATEGY_HOST_APPROVAL_UNAVAILABLE' }; }
module.exports = { candidate, simulate, publication };
