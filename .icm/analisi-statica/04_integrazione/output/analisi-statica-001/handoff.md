# Handoff 04_integrazione: analisi-statica-001

## Criteri di accettazione

- `node --test tests/ub-quality-lint.test.cjs tests/ub-quality.test.cjs tests/kit-extra-assets.test.cjs` e i test delle fasi 01-03: verdi. Esito: verificato.
- Elenco generato, ordinato, tracciato in Git; nessuna voce nei file nuovi. Esito: verificato.
- A18 eseguita con lo strumento vero. Esito: verificato.
- Misure in `../misure.md`.

## Azioni e motivi

- Aggiunto: `lintStep` in ub-quality.cjs, dopo i tipi e prima della copertura. Motivo: costa pochi secondi e una correzione cambia il codice che crapper e mutator misurano. Per ora stampa soltanto.
- Cambiato: aiuto `receiptRun` in tests/ub-quality.test.cjs, risponde al lint senza registrarlo. Motivo: il passo lint viene prima della copertura; nessuna asserzione cambia.
- Cambiato: `.gitignore` lascia passare solo l'elenco. Motivo: deve stare in Git, il resto di `.caronte/` no.
- Aggiunti: hash precedenti di ub-quality.cjs e della skill ub-mode in `previous-files.json`.

## Problemi vecchi nei file toccati (E2)

Restano cinque voci di `tools/ub-quality/ub-quality.cjs` (righe 180, 690, 1063 due volte, 1297), gravità media e bassa. Non corrette qui: le loro funzioni si provano solo con `tests/ub-quality.test.cjs`, circa 25 secondi per ogni mutante, e la fase ha come test mirato quello del passo lint. Restano nell'elenco per il comando di correzione della PR B.

## Duplicazioni motivate

- f3c9783b5c12, 7c4fa1f07ff5, 357d3dbe394e: aiuto `put` di quattro righe, uguale in altri test; ogni file di test si legge da solo.

Dryer: 3 coppie toccate, 3 motivate, 123 non toccate, log faace9879fc6
