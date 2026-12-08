# Handoff 02_consegna (P5) - isolamento-001

File: `isolated-delivery.cjs`, `tests/isolated-delivery.test.cjs`. `isolation.cjs` non modificato (nessuna estensione necessaria).

## API (isolated-delivery.cjs)
- `freezeCandidate({baseDir, candidateDir, allowedWrite, limits})` -> `{candidateDigest, patch, patchDigest, files:[{path,status A|M|D,preimageMode,mode,preimage,postimage}]}`; file ordinati per percorso.
- `deriveVerifyCopy(candidateDir, destDir)`: copia con digest identico.
- `confinedSpawnSync(command, args, {cwd, timeoutMs, backendName, env, runId, attemptId, role, envAllow, extraEnv, visibleRoots})` -> forma spawnSync (`status, signal, error, stdout, stderr`); su blocco `status:null`, `error.code='ECARONTE_BLOCCATO'`, `blocked:true`, `category`. CLI interna: `node isolated-delivery.cjs run-confined <spec.json>`.
- `writeTestReceipt(stateDir, {runId, attemptId, candidateDigest, patchDigest, policyDigest, tests, ok})` -> `{file, receipt}`; `validateReceipt(receipt, currentCandidateDigest)` -> `{valid, reasons}`.
- `validateReviewReport(report, {patchDigest, candidateDigest, criteriaIds})` -> `{valid, approved, reasons}`; `reportDigestOf`.
- `applyCandidate({repoRoot, patchFile, patchDigest, baseCommit, scopeFiles, receipt, report, confirm, journalDir, hooks})` -> `status` APPLIED | NOOP | RECOVERED | FALLITO | BLOCCATO (con `category`, `evidence`). `acquireRepoLock`, `releaseRepoLock`, `DEFAULT_LIMITS`, `OUTCOMES`.

## Punto di iniezione (a cura del coordinatore)
In `.claude/routing/delivery.cjs check` e `icm.cjs check` sostituire `spawnSync(command, args, {cwd, timeout, ...})` con
`confinedSpawnSync(command, args, {cwd, timeoutMs: timeout, backendName: process.env.CARONTE_ISOLATION_BACKEND})`.
Variabili: `CARONTE_ISOLATION_BACKEND` = `fake` | `sandlock` | `mxc`; `CARONTE_ISOLATION_ALLOW_FAKE=1` obbligatoria per `fake`. Il valore di ritorno non scrive sui fd: stdout/stderr sono stringhe e il chiamante deve scriverli sul log. Se `blocked`, trattare come check fallito.

## Test
`node --test tests/isolated-delivery.test.cjs`: 19 test, verdi. Copertura V11-V14 e confinedSpawnSync fail-closed. Skip motivati (win32): bit eseguibile non rappresentabile; symlink se non creabili.

## Limiti noti
- Il fingerprint di preimage assume byte identici ai blob (autocrlf=false forzato).
- Il solo cambio del bit eseguibile non e visto da `verifyScope`.
- Sandlock/MXC reali: run sempre BLOCCATO; esegue solo `fake` con ALLOW_FAKE.
- git invocato con config globale vuota in tmpdir (`os.devNull` non e accettato da git su Windows).
- Windows: git rifiuta nomi riservati (aux.txt); percorsi confrontati con realpath nativo.
