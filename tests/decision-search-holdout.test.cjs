'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { searchDecisions } = require('../tools/ptc-local/decision-search.cjs');

const ROOT = path.join(__dirname, '..');

// Richieste tenute da parte: eseguite una sola volta a modulo congelato.
const TROVATE = [
  ['disattivare CARONTE_LIGHT nel repository', 'dec-20261226-percorso-completo'],
  ['usare la PTC nel coordinatore', 'dec-20261226-ptc-conveniente'],
  ['SQLite per la memoria', 'dec-20261226-estensioni-rimandate'],
  ['quando faremo il giro completo di crapper', 'dec-20261226-qualita-mirata'],
];

const ESTRANEE = [
  'prenota un tavolo al ristorante',
  'elenca i film usciti nel 2025',
];

const risultati = (richiesta) => searchDecisions(ROOT, richiesta).results;
const ids = (richiesta) => risultati(richiesta).map((x) => x.id);

test('da parte: le richieste trovano la decisione attesa', (t) => {
  let a = 0;
  for (const [richiesta, atteso] of TROVATE) {
    const ottenuto = ids(richiesta);
    const trovata = risultati(richiesta).some((x) => x.id === atteso || x.replaces === atteso);
    if (trovata) a++;
    assert.ok(trovata, richiesta + ' -> ' + atteso + ' | ottenuto ' + ottenuto.join(', '));
  }
  t.diagnostic('Da parte: ' + a + ' su ' + TROVATE.length + ' trovate');
});

test('da parte: le richieste estranee escono con 1', (t) => {
  let b = 0;
  for (const richiesta of ESTRANEE) {
    const ottenuto = ids(richiesta);
    if (ottenuto.length === 0) b++;
    assert.equal(ottenuto.length, 0, richiesta + ' | ottenuto ' + ottenuto.join(', '));
  }
  t.diagnostic(b + ' su ' + ESTRANEE.length + ' con uscita 1');
});
