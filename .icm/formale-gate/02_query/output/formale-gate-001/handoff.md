# Handoff 02_query

Esito: porting JS completato; 184/184 sha coincidenti con `input/smt-results.json`, nessuna query diversa.

## Log azioni e motivi
- `formal/z3/smt.cjs`: combinatori puri (AND, OR, NOT, EQ, IMP, ITE) e `render`, spazi e a capo identici a Python.
- `formal/z3/queries.cjs`: una funzione per proprieta' (f03, f04, f05, f06, f07, f09, f10, f11) e `guarded` condiviso. Le chiavi degli oggetti mantengono l'ordine d'inserimento come i dict Python (spread = unione `|`).
- `formal/z3/expected.json`: copia con `cp` di `smt-results.json`.
- `tests/formal-z3-queries.test.cjs`: 9 test (id unici, conteggi, sha, metadati, alterazione, combinatori, render, get-model, no .smt2).

Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log non eseguito (dryer lanciato dall'orchestratore).
