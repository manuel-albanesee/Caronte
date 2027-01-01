'use strict';
// Il catalogo è dato di ingresso, non un meccanismo di autenticazione delle approvazioni.
const crypto = require('node:crypto');
function distinguish(cases) {
  for (const x of cases) {
    if (![x.consumed, x.reserved, x.quota, x.limit].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('input non valido');
    const total = x.consumed + x.reserved + x.quota;
    if (!Number.isSafeInteger(total)) throw Error('somma non sicura');
    const inclusive = total <= x.limit, strict = total < x.limit;
    if (inclusive !== strict) return { input: x, inclusive, strict };
  }
  return null; // ricerca limitata ai casi forniti, non prova di equivalenza
}
function resolve(witness, approvedExamples) {
  if (!witness || !Array.isArray(approvedExamples)) throw Error('testimone o esempi mancanti');
  const matching = approvedExamples.filter(e => ['consumed', 'reserved', 'quota', 'limit'].every(k => e[k] === witness.input[k]));
  const choices = new Set(matching.map(e => e.accepted));
  if (matching.some(e => typeof e.accepted !== 'boolean') || choices.size !== 1) return { status: 'needs-owner' };
  const value = matching[0].accepted;
  if (value === witness.inclusive && value !== witness.strict) return { status: 'resolved-by-existing-example', choice: 'inclusive' };
  if (value === witness.strict && value !== witness.inclusive) return { status: 'resolved-by-existing-example', choice: 'strict' };
  return { status: 'needs-owner' };
}
function freezeBytes(bytes, resolution) {
  if (!Buffer.isBuffer(bytes) || resolution.status !== 'resolved-by-existing-example' || resolution.choice !== 'inclusive') throw Error('versione non risolta');
  return { sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
}
module.exports = { distinguish, resolve, freezeBytes };
