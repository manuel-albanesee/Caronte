'use strict';
// Confronto limitato: stato iniziale valido, richiesta nuova e modalità enforce.
const { locateZ3, runZ3 } = require('../../.claude/routing/formal/z3.cjs');
const b = require('../../.claude/routing/formal/budget.cjs');
const MAX = 1000000; // Same bound as the projected ledger and the verified core.
const { digestOf } = require('../../.claude/routing/formal/config.cjs');
function replay(input, candidate) {
  const { consumed: c, reserved: r, quota: q, limit: l } = input;
  if (![c, r, q, l].every(x => Number.isSafeInteger(x) && x >= 0 && x <= MAX) || c + r > l || !['lt', 'le'].includes(candidate.op)) throw Error('Input non valido');
  let ledger = b.emptyLedger('fixture', l);
  const req = (id, quota) => ({ id, digest: id, kind: 'delega', quota, at: 1 });
  if (c) {
    ledger = b.reserve(ledger, req('past', c), { enforce: true }).ledger;
    ledger = b.settle(ledger, { id: 'past', evidence: 'misurato', samples: [{ key: 'past', tokens: c }] }).ledger;
  }
  if (r) ledger = b.reserve(ledger, req('held', r), { enforce: true }).ledger;
  if (b.audit(ledger).length) throw Error('Registro replay non valido');
  const expected = b.reserve(ledger, req('new', q), { enforce: true }).outcome === 'accepted';
  const actual = candidate.op === 'lt' ? c + r + q < l : c + r + q <= l;
  return { expected, actual };
}
function checkReservation(candidate, { z3 = locateZ3(), timeoutMs = 3000, spawn } = {}) {
  if (!candidate || Object.keys(candidate).join(',') !== 'op' || !['lt', 'le'].includes(candidate.op)) throw Error('Candidato non valido');
  if (!z3.file || z3.code) return { status: 'unavailable' };
  const vars = ['consumed', 'reserved', 'quota', 'limit'];
  const decl = vars.map(x => `(declare-const ${x} Int)\n(assert (and (>= ${x} 0) (<= ${x} ${MAX})))`).join('\n');
  const formula = `${decl}\n(assert (<= (+ consumed reserved) limit))\n(assert (<= (+ consumed reserved quota) 3000000))\n(assert (xor (<= (+ consumed reserved quota) limit) (${candidate.op === 'lt' ? '<' : '<='} (+ consumed reserved quota) limit)))\n(check-sat)\n`;
  const evidence = { formula, candidateDigest: digestOf(candidate), verifier: { version: z3.version, sha256: z3.sha256 } };
  const run = text => runZ3(z3.file, text, timeoutMs, spawn);
  const result = run(formula);
  if (result.error?.code === 'ETIMEDOUT') return { status: 'timeout', ...evidence };
  if (result.error || result.signal || result.status !== 0) return { status: 'error', ...evidence };
  const answer = result.stdout.trim();
  if (answer === 'unsat') return { status: 'equivalent-in-domain', ...evidence };
  if (answer !== 'sat') return { status: answer === 'unknown' ? 'unknown' : 'malformed', ...evidence };
  const model = run(formula + '(get-value (consumed reserved quota limit))\n');
  if (model.error || model.signal || model.status !== 0) return { status: 'inconclusive', ...evidence };
  const matched = /^sat\s*\(\(consumed (\d+)\)\s*\(reserved (\d+)\)\s*\(quota (\d+)\)\s*\(limit (\d+)\)\)\s*$/.exec(model.stdout);
  if (!matched) return { status: 'malformed', ...evidence };
  const input = Object.fromEntries(vars.map((x, i) => [x, Number(matched[i + 1])]));
  try { const values = replay(input, candidate); return values.expected !== values.actual ? { status: 'counterexample', input, ...values, ...evidence } : { status: 'spurious', input, ...evidence }; }
  catch { return { status: 'spurious', input, ...evidence }; }
}
module.exports = { checkReservation, replay };
