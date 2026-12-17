# Fase 05_workflow_psec: workflow GitHub Actions su runner self-hosted Windows con PSEC

Comandi dalla root. Contesto: su windows-latest (hosted) la sonda mxc si salta per "PSEC non abilitato" (vedi docs/Caronte_Esito_Test_MXC.md, sezione "Esito CI GitHub Actions"). L'utente ha scelto un workflow per un runner self-hosted con PSEC, per ottenere il dato reale su ProcessContainer e sul figlio Node 0xC0000142.

## File da produrre (solo questi)
1. `tests/mxc-windows-workflow.test.cjs` (node:test, SCRITTO PRIMA, TDD, senza dipendenze npm: parsing per righe/regex del YAML). Asserisce sul file `.github/workflows/mxc-windows-psec.yml`:
   - trigger solo `workflow_dispatch` (nessun `pull_request`, `pull_request_target`, `push`, `schedule`): un runner self-hosted non deve eseguire codice di PR altrui;
   - `runs-on` contiene `self-hosted`, `windows` e `psec` (label);
   - `permissions:` a livello workflow con `contents: read` e nessun `write`;
   - usa `actions/checkout`, `actions/setup-node` (node 24), `actions/setup-dotnet` (10.0.x) e `actions/upload-artifact`;
   - esegue `node --test tests/mxc-probe.test.cjs`;
   - c'e' un controllo che fa fallire il job se la sonda e' stata saltata (matrix.json assente) e il caricamento artefatti avviene `if: always()`;
   - `timeout-minutes` presente; nessun segreto o token scritto nel file.
2. `.github/workflows/mxc-windows-psec.yml`: workflow `mxc-windows-psec`, `on: workflow_dispatch` con input facoltativo `ref` non necessario (lascia fuori gli input), un job `probe` su `runs-on: [self-hosted, windows, psec]`, passi: checkout (fetch-depth 1), setup-node 24, setup-dotnet 10.0.x, stampa versioni (`node --version`, `dotnet --version`, `ver`), `node --test tests/mxc-probe.test.cjs` (senza fallire il passo di raccolta), verifica che `.icm/isolamento/05_ui_granulare/output/isolamento-001/matrix.json` esista altrimenti `exit 1` con messaggio "sonda saltata: PSEC non abilitato su questo runner" (leggi tests/mxc-probe.test.cjs per i percorsi reali di output e usali tutti), upload-artifact con matrix.json e il log del test, e un riepilogo nel `$GITHUB_STEP_SUMMARY` con le righe SKIP/ok della sonda. Azioni con tag di versione come in `.github/workflows/tests.yml` (checkout@v4, setup-node@v4; setup-dotnet@v4; upload-artifact@v4). Shell PowerShell o cmd coerente con Windows.
3. `docs/Caronte_Esito_Test_MXC.md`: aggiungi una sezione "Runner self-hosted con PSEC" con: prerequisiti della macchina (Windows 11 con PSEC abilitato come da `docs/development/build-and-test/ci-validation-infrastructure.md` e docs/backends/process-container/os-version-support.md di mxc; git, runner GitHub installato come servizio), come registrarlo con le label `self-hosted,windows,psec` (Settings > Actions > Runners > New self-hosted runner, `./config.cmd --labels psec`), avviso di sicurezza (solo `workflow_dispatch`, non abilitare su PR da fork, repo privato o gruppo di runner dedicato), come lanciare (`gh workflow run mxc-windows-psec.yml --ref <branch>`) e dove leggere l'esito (artefatti e summary), e che l'esito va riportato nella tabella del Runbook. Non cambiare il resto.
4. `.icm/mxc-ptc/05_workflow_psec/output/mxc-ptc-001/handoff.md` (log azioni e motivi, rosso->verde, 5-8 righe).

## Criterio di arresto
`node --test tests/mxc-windows-workflow.test.cjs` verde. Non toccare altro; non modificare `.github/workflows/tests.yml`.
