# 02_consegna — P5: candidato, patch, ricevute, review, apply (V11–V15)

Nuovo modulo `isolated-delivery.cjs` (root, CommonJS, solo node:) che usa `isolation.cjs`. NON modificare `.claude/routing/delivery.cjs` né `icm.cjs` (file di controllo: il collegamento lo fa il coordinatore dopo).

Esporta:
1. `freezeCandidate({baseDir, candidateDir, allowedWrite, limits})`: verifyScope + limiti (numero file, dimensione) + solo file regolari; ritorna `{candidateDigest, patch, patchDigest, files}`. La patch è unified diff derivato dall'host (git diff --no-index con percorsi normalizzati, o equivalente deterministico), con aggiunte/cancellazioni/bit eseguibile.
2. `deriveVerifyCopy(candidateDir, destDir)`: copia derivata per verifica e review; digest identico al candidato.
3. `confinedSpawnSync(command, args, {cwd, timeoutMs, backendName})` con forma di ritorno compatibile con `spawnSync` (`status`, `error`, `stdout`, `stderr`): esegue `node isolated-delivery.cjs run-confined <spec.json>` in un processo figlio sincrono, che usa `isolation.run`. Backend scelto da `CARONTE_ISOLATION_BACKEND`: `sandlock`/`mxc` (nel modulo nucleo il run è BLOCCATO), `fake` ammesso solo se `CARONTE_ISOLATION_ALLOW_FAKE=1`. Qualsiasi BLOCCATO → `status: null`, `error` con categoria; mai fallback non confinato.
4. Ricevute host: `writeTestReceipt(stateDir, {runId, attemptId, candidateDigest, patchDigest, policyDigest, tests, ok})` e `validateReceipt(receipt, currentCandidateDigest)`: zero test dove previsti, digest diverso, esito non ok → non valida (V11, RF-05).
5. Report revisore: `validateReviewReport(report, {patchDigest, candidateDigest, criteriaIds})`: schema, esiti `APPROVATO|DA_CORREGGERE|NON_VERIFICATO`, criteri sconosciuti o digest diverso o report incompleto → non valido (V12, RF-06).
6. `applyCandidate({repoRoot, patchFile, patchDigest, baseCommit, scopeFiles, receipt, report, confirm, journalDir})`: richiede `confirm === true`; lock per repo (file lock esclusivo, root canonica); verifica HEAD == baseCommit, fingerprint dei soli percorsi in scope (preimage) e digest di patch/ricevuta/report; `git apply --check` poi `git apply` SENZA `--index` (staging invariato, modifiche estranee preservate); journal con stato prima/dopo (`started`→`applied`/`failed`); replay dello stesso run non riapplica; conflitto o HEAD cambiato → blocco con evidenza (V13, V14). Due apply concorrenti: il secondo è bloccato dal lock.

Test (fixture in tmpdir, repo git sintetico, backend fake): V11 (positivo, test a zero match, candidato alterato), V12 (report incompleto/criterio sconosciuto/digest diverso; solo verificato+approvato arriva all'apply), V13 (apply con modifiche estranee e staging preesistente conservati; conflitto e cambio HEAD bloccano; replay no-op), V14 (apply concorrenti, interruzione simulata col journal), confinedSpawnSync con backend assente → errore senza esecuzione, con fake → esegue in env minimo. Skip motivati per capacità mancanti.

Fuori scope: collegamento in delivery.cjs/icm.cjs, integrazione Claude (P4), CLI `caronte isolate`.
Stop: `node --test tests/isolated-delivery.test.cjs` verde; handoff con API, skip, limiti.
