# Handoff 03_policy (ptc-default-001)

## Azioni e motivi
- Creato `tests/ptc-mcp-policy.test.cjs` (nessun altro file di codice toccato): prova budget, enforcing, matcher e messaggio per `mcp__ptc__ptc_run`.
- Harness del budget ricalcato da `tests/ptc-local-budget.test.cjs` (progetto git temporaneo, policy.json copiata con `dereference: true`, stato di sessione manipolato con `setState`, record in `calls.jsonl`).
- Harness dell'enforcing ricalcato da `tests/isolation-enforce.test.cjs` (hook `enforce-worker.cjs` via spawnSync, `baseEnv` senza variabili `CARONTE_*`, `isolatedEnv` per strict).
- Nessun file reale del repo e letto dal runner PTC; ambiente ripulito da `CARONTE_PTC_MCP`, `CARONTE_ECC_FULL`, `CARONTE_DELEGATION`.

## Casi
1. ptc_run passa con reads 24, negato con reads 25 (`coordinator_budget`).
2. ptc_validate mai negato e non addebitato.
3. Un record con 30 chiamate interne vale 1 lettura; 30 record superano maxReads.
4. ricerca-haiku ed Explore non isolati: run e validate ammessi.
5. Strict: run e validate negati.
6. `mcp__ptc__altro` negato con e senza strict.
7. Il hook non emette mai additionalContext ne deny sotto soglia: output null alla prima, seconda, terza, quarta lettura e con Bash, ptc_run, ptc_validate.
8. Matcher del sample (intercetta run, Read, Bash, non validate); dopo `install(root,false,null,true)` il matcher di coordinator-budget e tutti i matcher per evento coincidono col sample.
9. Il messaggio di `readBudgetError` cita `mcp__ptc__ptc_run`.

## Difetti trovati
Nessuno aperto. Un conflitto emerso al primo giro (hint alla terza lettura che rompeva 8 test di `tests/ptc-local-budget.test.cjs`) e risolto dalla decisione sotto.

## Modifica di decisione
- Il suggerimento alla terza lettura (PTC_HINT, additionalContext del hook) e stato rimosso dal codice di controllo.
- Motivo: 8 test esistenti del budget si aspettano `null` alla terza lettura.
- Criterio C4 riformulato: il hook coordinator-budget non emette mai additionalContext; il messaggio di `readBudgetError` cita `mcp__ptc__ptc_run`.
- Il caso (7) e stato riscritto di conseguenza; i test del budget risultano 38/38 (dichiarato dal coordinatore).

## Fixture symlink-safe
- In `project(t)` di `tests/ptc-mcp-policy.test.cjs` `fs.cpSync(..., { dereference: true })` e sostituito da `fs.copyFileSync` (come `tests/ptc-local-budget.test.cjs`), per funzionare sotto il mutator con root contenente symlink.
- Nessun altro `cpSync` nel file; casi e asserzioni invariati.
