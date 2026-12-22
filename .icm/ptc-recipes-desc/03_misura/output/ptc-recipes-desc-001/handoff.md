# Handoff 03_misura (ptc-recipes-desc-001)

## Log (Keep a Log)

- Aggiunto: `misura.md` con Sintesi, Confronto prima/dopo, Tabella, Ricette, Verdetto, Limiti. Motivo: confronto della descrizione completa delle ricette con la misura v3 precedente.
- Aggiunto: sottosezione `### Rimisura con le ricette descritte` in `docs/Caronte_PTC_Benchmark.md`, dopo `### Misura v3 delle ricette (reale)`, senza nuove sezioni `##`.
- Nota: le righe di Sintesi e Confronto sono copiate da `/tmp/claude-0/s/270953986217/scratchpad/righe.txt`, generato dall'orchestratore con `summaryLines`.

## Comandi

- Nessun comando shell eseguito dal worker (vincolo del brief). Il `node -e` di generazione e `node --test tests/ptc-bench-doc.test.cjs` restano all'orchestratore.

## Test del documento

- `tests/ptc-bench-doc.test.cjs`: non eseguito dal worker; da eseguire nel check ICM.

## Conclusione prima/dopo

Elencare le 14 ricette nella descrizione ha eliminato i piani liberi in C (da 4 a 0) e portato il risparmio su costUsd da -15.5% a -10.6% e su modelEquivalent da -39.8% a +2.8%. Con IC95 [-41.1%, 4.7%] che comprende lo zero e costo per successo ancora piu alto in C, la differenza non e distinguibile dal rumore e la decisione passa a «correggere e ripetere».
