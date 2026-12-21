'use strict';
// Registro statico delle ricette PTC (P1.1). Ogni ricetta e' un piano v1 equivalente piu' un percorso ottimizzato.
const RECIPES = Object.freeze({
  grep_rank: Object.freeze({
    id: 'grep_rank',
    revision: 1,
    args: Object.freeze(['pattern', 'glob', 'limit']),
    description: 'Classifica i file per numero di righe corrispondenti a pattern nel glob; limit 1-100 (default 10).',
  }),
});

module.exports = { RECIPES };
