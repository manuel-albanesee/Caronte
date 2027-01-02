'use strict';
// Generatore locale limitato al confronto di somme di variabili naturali.
const { digestOf } = require('../../.claude/routing/formal/config.cjs');
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const names = ['consumed', 'limit', 'quota', 'reserved'];
const validTerm = term => Array.isArray(term) && term.length > 0 && term.length <= names.length && term.every(x => names.includes(x)) && new Set(term).size === term.length && term.every((x, i) => !i || term[i - 1] < x);
function validate(c) {
  if (!c || Object.keys(c).sort().join(',') !== 'left,op,right' || c.op !== 'le' || !validTerm(c.left) || !validTerm(c.right)) throw Error('Candidato non valido');
  return c;
}
function generateReservation({ specification, approvedDigest, maxCandidates = 1000 }, { z3 = locateZ3(), timeoutMs = 3000 } = {}) {
  if (!specification || digestOf(specification) !== approvedDigest) throw Error('Riferimento alla specifica non corrispondente');
  if (specification.kind !== 'reservation-v1' || Object.keys(specification).sort().join(',') !== 'kind,target' || !Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 10000) throw Error('Specifica non valida');
  const target = validate(specification.target);
  if (z3.code || !z3.file) return { status: 'inconclusive', code: z3.code || 'FV_Z3_MISSING' };
  const terms = [];
  for (let mask = 1; mask < (1 << names.length); mask++) terms.push(names.filter((_, i) => mask & (1 << i)));
  terms.sort((a, b) => a.length - b.length || a.join(',').localeCompare(b.join(','), 'en'));
  const candidates = terms.flatMap(left => terms.map(right => ({ op: 'le', left, right }))).sort((a, b) => a.left.length + a.right.length - b.left.length - b.right.length || JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  const sum = xs => `(+ ${xs.map(x => 'v_' + x).join(' ')})`;
  const formula = c => `(<= ${sum(c.left)} ${sum(c.right)})`;
  const declarations = names.map(x => `(declare-const v_${x} Int)\n(assert (>= v_${x} 0))`).join('\n');
  let count = 0;
  for (const candidate of candidates) {
    if (count === maxCandidates) return { status: 'limit', count, maxCandidates };
    count++;
    const result = runZ3(z3.file, `${declarations}\n(assert (xor ${formula(candidate)} ${formula(target)}))\n(check-sat)\n`, timeoutMs);
    if (result.error || result.signal || result.status !== 0 || !['sat', 'unsat'].includes(result.stdout.trim())) return { status: 'inconclusive', count, maxCandidates };
    if (result.stdout.trim() === 'unsat') return { status: 'found', candidate, count, maxCandidates, specificationDigest: approvedDigest, verifier: { version: z3.version, sha256: z3.sha256 } };
  }
  return { status: 'exhausted', count, maxCandidates };
}
module.exports = { generateReservation };
