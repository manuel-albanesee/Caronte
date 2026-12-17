# Fase 04_ci_windows: esito della CI Windows e correzione del test POSIX-only

Comandi dalla root.

## Evidenze (lette dall'orchestratore, GitHub Actions del repo manuel-albanesee/Caronte)
- Workflow esistente `.github/workflows/tests.yml`: gira `node --test tests/*.test.cjs` su ubuntu-latest e windows-latest con Node 22 e 24, a ogni push. Non serve un nuovo workflow: il test `tests/mxc-probe.test.cjs` gira gia' su windows-latest.
- Run 50026238083 (branch claude/mxc-esito-test-ptc-poc, 2026-12-17), job 154212091300 "test (windows-latest, 22)": `ok 270 - sonda MXC: matrice A-D e varianti Node # SKIP Windows ProcessContainer non disponibile: PSEC non abilitato` (durata 34 s: sonda compilata e interrogata). Quindi su un runner GitHub-hosted Windows ProcessContainer NON e' disponibile e i casi A-E/N1-N9 non vengono eseguiti: nessun dato sul problema 0xC0000142.
- Upstream conferma l'impostazione: i test E2E che lanciano sandbox reali sono condizionati a `MXC_E2E_PSEC_CAPABLE_HOST` e le suite di validazione girano su pool dedicati (`matrix.pool`, schedulate), non su runner GitHub-hosted (docs/development/build-and-test/ci-validation-infrastructure.md e .github/workflows/SDK.Dotnet.Test.Job.yml nel clone /home/user/microsoft/mxc).
- Fallimento reale della stessa CI: su windows-latest (Node 22 e 24) `tests/ub-quality.test.cjs` test "--run esegue i tool con cwd nella radice del progetto" fallisce (`1 !== 0`) perche' usa tool finti `#!/bin/sh`, non eseguibili su Windows. Tutto il resto: 425 passati, 8 saltati.

## Da fare
1. `tests/ub-quality.test.cjs`: il test "--run esegue i tool con cwd nella radice del progetto" va saltato con motivo esplicito su win32 (`{ skip: process.platform === 'win32' ? 'tool finti POSIX (#!/bin/sh)' : false }`); i tool unclebob sono script POSIX e il wrapper non li supporta su Windows. Controlla che nessun altro test del file dipenda da script shell o da percorsi con `/`; correggi solo se serve. Nessuna modifica a `tools/ub-quality/ub-quality.cjs` salvo necessita' provata.
2. `docs/Caronte_Esito_Test_MXC.md`: aggiungi una sezione "Esito CI GitHub Actions (windows-latest)" con le evidenze sopra (run, job, riga SKIP, motivo, cosa significa: ProcessContainer non verificabile su runner hosted; serve un host con PSEC, runner self-hosted o macchina reale) e correggi la riga "Esito Windows: DA ESEGUIRE" in modo che dica: sonda eseguita su windows-latest ma saltata per PSEC non abilitato; l'esito su un host con PSEC resta DA ESEGUIRE. Non cambiare il resto.
3. `.icm/mxc-ptc/04_ci_windows/output/mxc-ptc-001/handoff.md` (log azioni e motivi, 4-6 righe).

## Criterio di arresto
`node --test tests/ub-quality.test.cjs` verde su Linux, doc aggiornato. Non toccare altro, non creare workflow.
