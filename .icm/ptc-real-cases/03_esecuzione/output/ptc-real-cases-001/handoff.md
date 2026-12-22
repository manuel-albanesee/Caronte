# Handoff 03_esecuzione (run ptc-real-cases-001)

## Esito
Misura completa eseguita una sola volta, senza ripresa. 30 righe pianificate, 30 eseguite e valide, 0 scartate. `spentUsd` 3.2489 (equivalente a listino, budget 10). `check-results` è eseguito dal verify della fase.

## Esecuzione
- claude 2.1.355.
- Comando: `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --out .icm/ptc-real-cases/03_esecuzione/output/ptc-real-cases-001/results.json --budget-usd 10`
- Avvio 2026-12-22T15:42:43Z, durata circa 8-10 minuti.

## Log di azioni e motivi
- Un primo tentativo è fallito prima di ogni sessione (spesa 0): `install.cjs` rifiutava `tools/ptc-local` e `CLAUDE.md` della copia. Corretto nella fase 02 escludendoli; poi unica misura completa.

## Anomalie (dati, non corretti a mano)
- R1: sbagliato 1 volta per variante (answer null).
- R4 variante C: 3 errori E_OUTPUT_TOO_LARGE.
- permission_denials numerosi su R1 (Bash negato): A 10, C 14, in 3 run.
- R2: la variante C non ha mai usato ptc_run (ha usato Bash).
- R1 variante C: un run senza ptc_run.
- ToolSearch compare in C (strumenti MCP differiti) e 2 volte in R5 A.

## Note
`results.json` e `tabella.md` sono scritti dal runner e non modificati.
