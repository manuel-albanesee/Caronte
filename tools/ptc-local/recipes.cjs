'use strict';
// Registro statico delle ricette PTC (P1.1, P1.2). Ogni ricetta e' un piano v1 di riferimento piu' un percorso ottimizzato.
const recipe = (id, args, description) => Object.freeze({ id, revision: 1, args: Object.freeze(args), description });

const RECIPES = Object.freeze({
  grep_rank: recipe('grep_rank', ['pattern', 'glob', 'limit'], 'Classifica i file per numero di righe corrispondenti a pattern nel glob; limit 1-100 (default 10).'),
  file_stats: recipe('file_stats', ['glob'], 'Per ogni file del glob: byte, righe e caratteri (punti di codice) del testo normalizzato.'),
  grep_count: recipe('grep_count', ['pattern', 'glob', 'unit', 'limit'], 'Conta per file le righe (unit lines, default) o le occorrenze (occurrences) di pattern; limit 1-100 opzionale.'),
  multi_grep: recipe('multi_grep', ['patterns', 'glob'], 'Conta per file le righe corrispondenti a ciascuno di 1-10 pattern distinti.'),
  file_headers: recipe('file_headers', ['glob', 'lines'], 'Prime lines righe (1-20, default 1) di ogni file del glob, senza BOM e con fine riga normalizzata.'),
  file_sections: recipe('file_sections', ['path', 'start', 'end', 'mode'], 'Estrae le sezioni di un file delimitate da regex start e (opzionale) end; mode first|all (default all), massimo 50 sezioni.'),
  log_summary: recipe('log_summary', ['path', 'format'], 'Riepilogo di un log con timestamp iso8601: voci, continuazioni, orfane, primo/ultimo istante, conteggio per livello.'),
});

module.exports = { RECIPES };
