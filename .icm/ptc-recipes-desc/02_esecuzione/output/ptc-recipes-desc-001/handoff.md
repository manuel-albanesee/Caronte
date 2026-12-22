# Handoff 02_esecuzione: rimisura reale A/C con descrizione corretta

Run: `.icm/ptc-recipes-desc/run.json` (runId `ptc-recipes-desc-001`). Fase senza modifiche al codice: nessun crapper né mutator.

## Log (Keep a Log)

### Eseguito
- Misura lanciata una sola volta, senza `--resume`, dall'orchestratore:
  `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --out .icm/ptc-recipes-desc/02_esecuzione/output/ptc-recipes-desc-001/results.json --budget-usd 10`
- Nessuna ripresa. Nessuna riga scartata o corretta a mano.
- Seed, modello, prompt, runner e scenari invariati rispetto alla misura precedente.

### Osservato
- Le sessioni C hanno ricevuto la nuova descrizione della fase 01.
- La variante A, invariata, è passata dall'83.3% al 91.7% di accuratezza tra le due misure. È variabilità del campione, non un effetto della descrizione.

### Anomalie
- Errori `E_SCHEMA` nella variante C:
  - B02: 7 errori, per valori non ammessi in `unit` e `limit` di `grep_count`;
  - B04: 4 errori.
- B04 senza JSON per limite di turni: 1 riga della variante A e 2 righe della variante C.

## Fatti

- Versione `claude`: 2.1.355.
- Inizio: 2026-12-22T14:54:06Z. Fine: 14:59:07Z. Durata: circa 5 minuti.
- Righe: 24 pianificate, 24 eseguite, 24 valide, 0 scartate.
- `spentUsd`: 2.6400 (misura precedente: 2.82).
- `check-results`: esce 0.

## Nota sul costo

`costUsd` e `spentUsd` sono un equivalente a listino, non un addebito.

## Output

- `results.json` e `tabella.md` sono scritti dal runner e non vanno corretti a mano.
- Il verify della fase e il check ICM restano all'orchestratore.
