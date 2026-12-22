'use strict';
// Registro statico delle ricette PTC (P1.1, P1.2). Ogni ricetta e' un piano v1 di riferimento piu' un percorso ottimizzato.
// La scheda (card) e' il dato lessicale per il resolver (P2.1): frasi gia' normalizzate (minuscole, senza accenti).
const deepFreeze = (o) => {
  Object.values(o).forEach((v) => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
};
const card = (itIntents, itKeywords, enIntents, enKeywords, negatives, required) => ({
  it: { intents: itIntents, keywords: itKeywords },
  en: { intents: enIntents, keywords: enKeywords },
  negatives,
  required,
});
// Scopo di una riga (<=60 caratteri, senza a capo) mostrato nella descrizione di ptc_run.
const USE = {
  grep_rank: 'file con piu righe corrispondenti',
  file_stats: 'byte, righe e caratteri per file',
  grep_count: 'righe o occorrenze di una regex per file',
  multi_grep: 'piu regex: conteggi, o righe trovate con output text',
  file_headers: 'prime righe; per campi (name, model) filtra con match',
  file_sections: 'sezioni di un file tra due regex',
  log_summary: 'riepilogo log: voci, livelli, orfane',
  json_extract: 'un campo da molti JSON',
  config_compare: 'differenze tra due JSON',
  icm_summary: 'stato di un run ICM: fasi valide e prossima',
  duplicate_detection: 'file identici byte per byte',
  project_inventory: 'file e byte per estensione',
  symbol_refs: 'usi di un identificatore JS',
  dependency_scan: 'import, cicli e non risolti nei JS',
};
const recipe = (id, args, description, c) => deepFreeze({ id, revision: 1, access: 'read', args, use: USE[id], description, card: c });

const RECIPES = Object.freeze({
  grep_rank: recipe('grep_rank', ['pattern', 'glob', 'limit'], 'Classifica i file per numero di righe corrispondenti a pattern nel glob; limit 1-100 (default 10).',
    card(['classifica i file', 'classifica file', 'classificare i file', 'ordina i file per'], ['classifica', 'classificare', 'piu righe', 'corrispondenti'],
      ['rank files', 'rank the files', 'top files by'], ['rank', 'ranking', 'most matches', 'most lines'],
      ['conta', 'count', 'occorrenze', 'occurrences', 'how many', 'quante'], ['pattern', 'glob'])),
  file_stats: recipe('file_stats', ['glob'], 'Per ogni file del glob: byte, righe e caratteri (punti di codice) del testo normalizzato.',
    card(['statistiche dei file', 'byte e righe', 'dimensione dei file', 'quanto pesano i file'], ['statistiche', 'dimensione', 'dimensioni', 'byte', 'caratteri'],
      ['file statistics', 'file stats', 'size of the files', 'bytes and lines'], ['stats', 'statistics', 'size', 'bytes', 'characters'],
      ['duplicati', 'duplicate', 'inventario', 'inventory'], ['glob'])),
  grep_count: recipe('grep_count', ['pattern', 'glob', 'unit', 'limit'], 'Conta per file le righe (unit lines, default) o le occorrenze (occurrences) di pattern; limit 1-100 opzionale.',
    card(['conta le righe', 'conta le occorrenze', 'conta tutte le occorrenze', 'quante righe', 'quante occorrenze', 'conta per file'], ['conta', 'contare', 'occorrenze', 'occorrenza', 'conteggio', 'quante'],
      ['count lines', 'count occurrences', 'count the occurrences', 'how many times', 'how many lines'], ['count', 'occurrences', 'occurrence', 'tally'],
      ['classifica', 'rank', 'ranking', 'ciascun pattern', 'ogni pattern', 'each pattern', 'multiple patterns', 'piu pattern', 'several patterns'], ['pattern', 'glob'])),
  multi_grep: recipe('multi_grep', ['patterns', 'glob', 'output'], 'Conta per file le righe corrispondenti a ciascuno di 1-10 pattern distinti (output counts, default) oppure restituisce le righe trovate (output text).',
    card(['piu pattern', 'pattern diversi', 'ciascun pattern', 'ogni pattern', 'righe per ciascun pattern'], ['multi', 'termini', 'piu termini'],
      ['multiple patterns', 'each pattern', 'several patterns', 'count each pattern'], ['patterns', 'multi', 'several terms'],
      ['classifica', 'rank', 'ranking'], ['patterns', 'glob'])),
  file_headers: recipe('file_headers', ['glob', 'lines', 'match'], 'Prime lines righe (1-20, default 1) di ogni file del glob, senza BOM e con fine riga normalizzata; match (regex) tiene solo le righe corrispondenti tra quelle.',
    card(['prime righe di ogni file', 'prime righe dei file', 'intestazione dei file', 'intestazioni dei file'], ['intestazione', 'intestazioni', 'header', 'headers', 'prime righe', 'incipit'],
      ['first lines of each file', 'first lines of every file', 'file headers', 'head of each file'], ['header', 'headers', 'first lines', 'head'],
      ['conta', 'count'], ['glob'])),
  file_sections: recipe('file_sections', ['path', 'start', 'end', 'mode'], 'Estrae le sezioni di un file delimitate da regex start e (opzionale) end; mode first|all (default all), massimo 50 sezioni.',
    card(['estrai la sezione', 'estrai le sezioni', 'sezione tra', 'sezioni delimitate'], ['sezione', 'sezioni', 'delimitate', 'delimitata'],
      ['extract the section', 'extract sections', 'section between', 'sections delimited'], ['section', 'sections', 'delimited'],
      ['json', 'log'], ['path', 'start'])),
  log_summary: recipe('log_summary', ['path', 'format'], 'Riepilogo di un log con timestamp iso8601: voci, continuazioni, orfane, primo/ultimo istante, conteggio per livello.',
    card(['riepilogo del log', 'riassumi il log', 'riepiloga il log', 'sintesi del log'], ['log', 'riepilogo', 'livelli', 'timestamp'],
      ['summarize the log', 'log summary', 'summarise the log'], ['log', 'summary', 'levels', 'timestamp'],
      ['icm', 'run'], ['path'])),
  json_extract: recipe('json_extract', ['glob', 'pointer'], 'Valore al pointer RFC 6901 in ogni file JSON del glob: found con valore, missing o invalid_json per file.',
    card(['estrai il valore json', 'valore al pointer', 'leggi il campo json', 'estrai il campo'], ['json', 'pointer', 'campo', 'valore'],
      ['extract the json value', 'json value at', 'value at pointer', 'read the json field'], ['json', 'pointer', 'field', 'value'],
      ['confronta', 'compare'], ['glob', 'pointer'])),
  config_compare: recipe('config_compare', ['left', 'right', 'pointer'], 'Differenze strutturali tra due file JSON (added, removed, changed per pointer); pointer opzionale restringe il confronto.',
    card(['confronta le configurazioni', 'confronta i file json', 'differenze tra due file', 'differenze tra le configurazioni', 'confronta le config'], ['confronta', 'confronto', 'differenze', 'configurazioni', 'configurazione', 'diff'],
      ['compare the configurations', 'compare two config files', 'compare configs', 'differences between two files'], ['compare', 'comparison', 'differences', 'configurations', 'config', 'diff'],
      ['estrai', 'extract'], ['left', 'right'])),
  icm_summary: recipe('icm_summary', ['run'], 'Stato di un run ICM: complete, incomplete, missing o invalid, prossima fase e fasi con esito e motivo.',
    card(['stato del run', 'stato del run icm', 'riepilogo del run', 'a che fase'], ['icm', 'run', 'fase', 'fasi'],
      ['status of the run', 'icm run status', 'run status', 'which phase'], ['icm', 'run', 'phase', 'phases'],
      ['log', 'duplicati'], ['run'])),
  duplicate_detection: recipe('duplicate_detection', ['glob', 'minBytes'], 'File duplicati byte per byte nel glob (gruppi per dimensione, sha256 e conferma); minBytes default 1.',
    card(['trova i file duplicati', 'file duplicati', 'file identici', 'trova duplicati'], ['duplicati', 'duplicato', 'identici', 'doppioni'],
      ['find duplicate files', 'duplicate files', 'identical files', 'find duplicates'], ['duplicates', 'duplicate', 'identical', 'dedupe'],
      ['simbolo', 'symbol'], ['glob'])),
  project_inventory: recipe('project_inventory', ['glob'], 'Inventario dei file del glob (default **) per estensione: numero di file e byte.',
    card(['inventario dei file', 'inventario del progetto', 'quanti file per estensione', 'file per estensione'], ['inventario', 'estensione', 'estensioni'],
      ['project inventory', 'inventory of files', 'files by extension', 'how many files per extension'], ['inventory', 'extension', 'extensions'],
      ['duplicati', 'duplicate'], [])),
  symbol_refs: recipe('symbol_refs', ['glob', 'symbol'], 'Occorrenze di un identificatore nei file JavaScript del glob: textual (testo intero) e semantic (token di codice, commenti e stringhe esclusi).',
    card(['riferimenti al simbolo', 'dove e usato', 'usi del simbolo', 'occorrenze del simbolo', 'dove viene usata la funzione'], ['simbolo', 'simboli', 'identificatore', 'riferimenti'],
      ['references to the symbol', 'where is used', 'where is the symbol used', 'usages of the symbol', 'find references'], ['symbol', 'identifier', 'references', 'usages'],
      ['duplicati', 'duplicate'], ['symbol'])),
  dependency_scan: recipe('dependency_scan', ['glob'], 'Dipendenze dei file JavaScript del glob (import, export from, require, import()): archi, esterni, non risolti e cicli.',
    card(['dipendenze dei file', 'grafo delle dipendenze', 'cicli di import', 'dipendenze circolari', 'analizza le dipendenze'], ['dipendenze', 'dipendenza', 'import', 'cicli', 'circolari'],
      ['dependency graph', 'import cycles', 'circular dependencies', 'scan dependencies', 'file dependencies'], ['dependencies', 'dependency', 'imports', 'cycles', 'circular'],
      ['duplicati', 'duplicate'], ['glob'])),
});

module.exports = { RECIPES };
