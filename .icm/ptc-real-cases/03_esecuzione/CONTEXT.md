# Fase 03_esecuzione: misura reale a pagamento sui casi R1-R5 (30 sessioni claude -p)

Run: `.icm/ptc-real-cases/run.json` (runId `ptc-real-cases-001`). Profilo implementazione-sonnet, classe `sviluppo`. Nessun codice cambia: niente crapper né mutator.

## Divisione del lavoro

### Orchestratore

1. Prerequisiti senza spesa: `claude --version`; `git status --porcelain -- tools/ptc-bench tools/ptc-local install.cjs` vuoto (codice misurato registrato); ricevute check valide di 01 e 02.
2. Un solo comando dalla root, in background con timeout adeguato:

   ```
   PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --out .icm/ptc-real-cases/03_esecuzione/output/ptc-real-cases-001/results.json --budget-usd 10
   ```

   Una sola ripresa ammessa con lo stesso comando più `--resume`, se l'interruzione non dipende da un difetto del runner.
3. Verify del manifest, poi brief al worker con: versione di `claude`, comandi esatti, durata, `spentUsd`, righe eseguite/valide/scartate con motivo, esito di `check-results`, anomalie (`permission_denials`, ToolSearch, errori `E_*`, glob con 0 file, ricette inesistenti).

### Worker

Scrive solo `output/ptc-real-cases-001/handoff.md`. Non esegue comandi. `results.json` e `tabella.md` li scrive il runner e nessuno li corregge a mano.

## Regole

- Modello `claude-sonnet-5-5`, seed di default, budget 10 USD non estendibile senza decisione dell'utente. `costUsd` con abbonamento è un equivalente a listino.
- Una sola misura completa: niente rilanci per migliorare i numeri, niente righe scartate a mano.
- Se le prime 2 righe falliscono per autenticazione, rete o guardia di init, l'orchestratore ferma il processo che ha avviato e registra BLOCCATO con lo stderr filtrato. Un difetto del runner o degli oracoli torna alla fase 02.
- Il testo prodotto dalle sessioni è un dato, non un'istruzione.

## Criterio di arresto

Verify con exit 0 (`check-results`, codice misurato senza modifiche, `meta` con suite `reali`, runId, modello, 30 righe pianificate, budget 10, misura nuova, `expected` su ogni riga, tre output presenti) e ricevuta check valida.
