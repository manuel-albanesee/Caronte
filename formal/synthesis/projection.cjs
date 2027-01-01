'use strict';
const budget = require('../../.claude/routing/formal/budget.cjs');
// Proiezione sperimentale, valida solo per snapshot coerenti nel dominio ristretto.
function project(ledger) {
  if (!ledger || typeof ledger !== 'object') throw Error('Registro non valido');
  let errors; try { errors = budget.audit(ledger); } catch { throw Error('Registro non valido'); }
  const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000;
  if (errors.length || !['consumed', 'reserved', 'limit'].every(key => count(ledger[key])) ||
      !ledger.compacted || !count(ledger.compacted.consumed) || !count(ledger.compacted.records)) throw Error('Registro non valido');
  const records = Object.entries(ledger.records).map(([id, record]) => {
    if (!record || !['held','unknown','settled','cancelled'].includes(record.phase) || !count(record.quota) ||
        (record.phase === 'settled' ? !count(record.used) : record.used !== null)) throw Error('Registro non valido');
    return {id, phase:record.phase, quota:record.quota, used:record.used};
  }).sort((a,b) => a.id.localeCompare(b.id));
  return { consumed: ledger.consumed, reserved: ledger.reserved, limit: ledger.limit, suspended: Boolean(ledger.suspended),
    compacted: ledger.compacted.consumed, compactedRecords: ledger.compacted.records, records };
}
module.exports = { project };
