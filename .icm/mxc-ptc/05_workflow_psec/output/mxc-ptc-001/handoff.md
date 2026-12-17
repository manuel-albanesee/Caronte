# Handoff 05_workflow_psec

- Scritto prima `tests/mxc-windows-workflow.test.cjs` (7 test, asserzioni su righe/regex, nessuna dipendenza npm). Rosso: 7 test, 0 passati, 7 falliti (workflow assente).
- Scritto `.github/workflows/mxc-windows-psec.yml`: solo `workflow_dispatch` (un runner self-hosted non deve eseguire codice di PR), `permissions: contents: read`, nessun segreto, `timeout-minutes: 45`.
- Il passo sonda termina sempre con `exit 0` e salva il log; il passo successivo fallisce con "sonda saltata: PSEC non abilitato su questo runner" se manca `matrix.json` (unico percorso di output in `tests/mxc-probe.test.cjs`: fase 05 `isolamento-001`).
- Riepilogo e upload-artifact con `if: always()`; azioni v4 come in `tests.yml` (non modificato).
- Aggiunta in `docs/Caronte_Esito_Test_MXC.md` la sezione "Runner self-hosted con PSEC" (prerequisiti, registrazione, sicurezza, uso, esito). Resto invariato.
- Verde: `node --test tests/mxc-windows-workflow.test.cjs` 7 test, 7 passati, 0 falliti.
- Difetto: `matrix.json` è versionato, quindi dopo il checkout esiste sempre e il controllo "sonda saltata" passava sempre (artefatto con il vecchio file).
- Correzione: step `Rimuovi matrix.json versionato` prima della sonda (`Remove-Item -Force -ErrorAction SilentlyContinue`) e test di ordine; rosso 8 test, 7 passati, 1 fallito; verde sotto.
- Limiti: actionlint non disponibile, YAML non validato da un linter; workflow non eseguito (container Linux), non provato su un runner reale.
