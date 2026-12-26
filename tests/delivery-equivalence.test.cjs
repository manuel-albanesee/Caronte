'use strict';
// Equivalenza di enforceWorker e review: ogni riga della fixture, generata dal codice precedente alla divisione in funzioni,
// deve dare lo stesso esito, lo stesso messaggio e lo stesso stato su disco.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const golden = require('./fixtures/delivery-golden.json');
const { ROWS, evaluate, close } = require('./fixtures/delivery-golden-generate.cjs');

const kit = path.resolve(__dirname, '..');
const attese = new Map(golden.righe.map(({ id, ...riga }) => [id, riga]));
after(close);

test('la fixture copre esattamente la matrice, senza righe doppie', () => {
  assert.deepEqual([...attese.keys()].sort(), ROWS.map(row => row.id).sort());
  assert.equal(attese.size, golden.righe.length);
});

for (const tipo of ['enforce', 'review']) {
  test(`${tipo}: esito, messaggio e stato invariati`, () => {
    const righe = ROWS.filter(row => row.tipo === tipo);
    assert.ok(righe.length > 0);
    for (const row of righe) assert.deepEqual(evaluate(kit, row), attese.get(row.id), row.id);
  });
}
