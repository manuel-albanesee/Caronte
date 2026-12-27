# Misure su Caronte (27/12/2026, Linux, 4 processori)

Scansione completa: 6 s per 216 file; 208 problemi in 79 file (alta 8, media 79, bassa 121).
Dieci file con la base: 3,1 s (due analisi, versione attuale e precedente).
Falsi positivi: letti a campione circa 60 casi di 22 regole. Tre regole sopra il 20% sono state spente (E9): no-unenclosed-multiline-block 34 casi su 34 voluti, updated-loop-counter 4 su 4, no-control-regex 2 su 2. Tra le regole rimaste restano 5 falsi allarmi: no-element-overwrite 1 (light-path.cjs:178, memoria voluta), hashing 3 (sha1 richiesto dal formato di Git), code-eval 1 (in un test). Sono casi da eccezione motivata nella PR B.
Nuovi per consegna: ultime 10 PR di codice unite, confronto con la loro base: 0, 0, 1, 1, 1, 1, 3, 4, 7, 22; mediana 1. I 22 della PR 36 sono variabili di un'unica riga di un test mai usate, vere.
Righe inserite in cima: 60 file, 64 problemi, due righe aggiunte in testa a ogni file: tutte le impronte invariate.
Non eseguito spurio: nessuno su Linux. Windows non provato: la CI non installa lo strumento (E6).
A18: eseguita con ESLint 10.17.0 e sonarjs 4.2.3 veri, superata.

## Problemi veri trovati

- `tools/caronte-bench/bench.cjs:152`, `tools/ptc-local/compile-recipe.cjs:103` e `:105`: argomenti passati a funzioni che non li ricevono.
- `tests/quality-receipt.test.cjs:1119`: `delete` sul risultato di una funzione, che non cancella nulla.
- `tests/isolation.test.cjs:46`: condizione con due rami uguali.
- `tests/decision-search.test.cjs:598`: `2 / 2` scritto apposta nella formula, innocuo.

Test, crapper e mutator non li avevano segnalati.
