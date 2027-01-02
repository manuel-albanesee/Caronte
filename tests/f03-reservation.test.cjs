'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { digestOf } = require('../.claude/routing/formal/config.cjs');
const { generateReservation } = require('../formal/synthesis/reservation.cjs');
const spec = { kind: 'reservation-v1', target: { op: 'le', left: ['consumed', 'quota', 'reserved'], right: ['limit'] } };
test('la prenotazione è generata localmente da somme con Z3 senza chiamare provider', () => {
  let calls = 0;
  const result = generateReservation({ specification: spec, approvedDigest: digestOf(spec) }, { provider: () => { calls++; throw Error('vietato'); } });
  assert.equal(result.status, 'found'); assert.deepEqual(result.candidate, spec.target); assert.equal(calls, 0);
});
test('rifiuta specifica cambiata e campi eseguibili', () => {
  assert.throws(() => generateReservation({ specification: spec, approvedDigest: 'alterato' }), /non corrispondente/);
  const changed = structuredClone(spec); changed.target.code = 'process.exit()';
  assert.throws(() => generateReservation({ specification: changed, approvedDigest: digestOf(changed) }), /non valido/);
});
