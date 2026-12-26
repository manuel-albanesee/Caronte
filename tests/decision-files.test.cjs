'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const M = require('../tools/ptc-local/decision-search.cjs');

const ROOT = path.join(__dirname, '..');

const TARATURA = [
  ['posso usare il percorso leggero per una piccola modifica a Caronte?', 'dec-20261226-percorso-completo'],
  ['lanciare mutator su tutto il codice adesso', 'dec-20261226-qualita-mirata'],
  ["implementare l'opzione --changed di ub-quality", 'dec-20261226-changed-solo-testi'],
  ['bloccare i subagent di altri plugin', 'dec-20261226-subagent-esterni'],
  ['rendere facoltativo Z3 per risparmiare tempo', 'dec-20261226-tla-z3-obbligatori'],
  ['fare solo una parte del piano di verifica formale', 'dec-20261226-piano-formale-completo'],
  ['automatizzare tutta la software factory', 'dec-20261226-factory-rimandata'],
  ['salvare le decisioni in un database o in Teseo', 'dec-20261226-memoria-locale'],
  ['aggiungere il supporto a C++ nel controllo qualità', 'dec-20261226-ordine-linguaggi'],
  ['rendere obbligatorio il riuso delle funzioni trovate', 'dec-20261226-riuso-suggerimento'],
];

const ESTRANEE = [
  'ricetta della torta di mele',
  'che tempo fa domani a Milano',
  'come si configura un router wifi',
  'tradurre una lettera in inglese',
];

function cerca(query) {
  let out = '';
  const io = { stdout: { write: (s) => { out += s; } }, stderr: { write: () => {} }, cwd: ROOT };
  const code = M.main(['--json', query], io);
  return { code, out };
}

test('i file reali sono validi e almeno 12', () => {
  const r = M.checkAll(ROOT);
  assert.deepEqual(r.problems, []);
  assert.ok(r.files >= 12);
});

test('misura: le richieste di taratura trovano la decisione attesa', (t) => {
  let primi = 0;
  for (const [query, id] of TARATURA) {
    const { code, out } = cerca(query);
    assert.equal(code, 0, query);
    const results = JSON.parse(out).results;
    // Una decisione superata in futuro vale come trovata se compare la sua sostituta.
    const trovata = (x) => x.id === id || x.replaces === id;
    assert.ok(results.some(trovata), query + ' -> ' + id);
    if (trovata(results[0])) primi++;
  }
  t.diagnostic('primo posto: ' + primi + ' su ' + TARATURA.length);
});

test('misura: le richieste estranee escono con 1', () => {
  for (const query of ESTRANEE) {
    assert.equal(cerca(query).code, 1, query);
  }
});
