'use strict';
const budget = require('../../.claude/routing/formal/budget.cjs');
// La proiezione rifiuta i registri incoerenti e i totali fuori dal dominio dell'interprete.
function project(ledger) {
  if (!ledger || typeof ledger !== 'object') throw Error('Registro non valido');
  let errors; try { errors = budget.audit(ledger); } catch { throw Error('Registro non valido'); }
  if (errors.length || !['consumed', 'reserved', 'limit'].every(key => Number.isSafeInteger(ledger[key]) && ledger[key] >= 0 && ledger[key] <= 1000000)) throw Error('Registro non valido');
  return { consumed: ledger.consumed, reserved: ledger.reserved, limit: ledger.limit, suspended: Boolean(ledger.suspended), compacted: ledger.compacted.consumed };
}
module.exports = { project };
