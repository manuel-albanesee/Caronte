# Handoff 02_esecuzione (run ptc-bench-v3-live-001)

## Log (Keep a Log)

### Added
- `results.json` e `tabella.md` prodotti dal runner nella cartella di output della fase. Nessuna correzione manuale. Il worker ha scritto solo questo handoff.

### Changed
- Nessun file del runner, degli scenari o dei prompt è stato modificato in questa fase. Seed e modello invariati (seed 20260512, claude-sonnet-5-5).

### Fixed
- Nulla. Un difetto del runner richiederebbe una nuova consegna della fase 01.

## Fatti

- Versione: claude 2.1.355 (Claude Code), dichiarata anche in `results.json` (`meta.claudeVersion`).
- Comando eseguito dalla root dall'orchestratore, una sola volta, senza `--resume`:

  ```
  PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --out .icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json --budget-usd 10
  ```

- Durata: inizio 2026-12-22T14:35:36Z, fine 14:41:08Z (circa 5 min 32 s).
- Budget: spentUsd 2.8241 su BUDGET_USD 10. `stoppedForBudget` è false.
- Righe: 24 pianificate, 24 eseguite, 24 valide, 0 scartate (nessun motivo di scarto da riportare).
- Controllo: `node tools/ptc-bench/live-v3.cjs check-results --in .icm/ptc-bench-v3-live/02_esecuzione/output/ptc-bench-v3-live-001/results.json` esce con 0.

## Anomalie osservate

- Rifiuti di permesso (`permission_denials`) su Bash in entrambe le varianti (A e C).
- ToolSearch in 11 sessioni C su 12: `ptc_run` è uno strumento differito e va cercato prima dell'uso.
- Errori `E_SCHEMA`: in B03 il modello ha inventato la ricetta `json_fields`. Presenti anche errori `E_TOOL`.
- B04 fallisce in 2 repliche su 3 per ciascuna variante: tre righe senza JSON per limite di turni, una riga C con JSON errato.
- Causa osservata della scarsa adozione di `ptc_run`: la sua descrizione cita solo la ricetta `grep_rank`, e il contratto `docs/Caronte_PTC_Locale_Contratto.md` che essa richiama non esiste nel progetto installato.

## Nota sul costo

`costUsd` e `spentUsd` sono equivalenti a listino calcolati con abbonamento, non un addebito reale.

## Stato

Criterio di arresto soddisfatto lato worker: handoff scritto. Restano all'orchestratore la rilettura e il check ICM della fase. Nessuna ripresa o rilancio necessari.
