# Handoff 01_lab

## Esito
Creati registro dei 12 difetti, helper formal-lab e autotest. Nessun file esistente modificato.

## File
- tests/fixtures/formal/findings.json
- tests/helpers/formal-lab.cjs
- tests/formal-lab.test.cjs

## Log azioni e motivi
- Registro con campi esatti e titoli dalla tabella di fatti.md.
- Helper con API di decisione.md; ripulisce CARONTE_*, CLAUDE_*, NODE_OPTIONS al require; cleanEnv ricalcola il filtro.
- interleaveRead usa la lettura reale originale e ripristina in finally; hits 0 lancia Error di impianto.
- Autotest con registro temporaneo (X1 aperto, X2 corretto), 15 test, nessuno saltato.
- crapper, dryer, mutator non applicabili (D10: output sotto tests/).
- Correzione revisione 1: gitRepo usa GIT_CONFIG_GLOBAL 'NUL' su win32 (os.devNull su altre piattaforme), come tests/light-path.test.cjs.
- Correzione revisione 2: autotest del registro reale rinominato «registro reale: 12 voci e file esistenti», senza asserzione sullo stato (non fallisce quando una PR corregge un difetto).

- Correzione Windows: tempDir usa fs.realpathSync.native (os.tmpdir() puo contenere nome 8.3 RUNNER~1, delivery.cjs usa .native); R1, R2a, R2b non falliscono piu con File fuori dal perimetro scrivibile.
## Test
node --test tests/formal-lab.test.cjs: 15 pass, 0 fail, 0 skipped.
