# Handoff 04_del_a

File modificato: isolated-delivery.cjs (solo refactor, comportamento invariato).

confinedSpawnSync -> blockedResult, selectConfinedBackend, buildConfinedSpec, confinedHostEnv, killedResult, translateConfinedResult, runConfinedRunner.

applyCandidate -> normalizeApplyArgs, checkApplyArgs, checkApplyScope, resolveApplyRepo, applyLocked, readVerifiedPatch, checkApplyReceipt, checkApplyReport, validateApplyEvidence, resolveJournalPath, readJournal, loadApplyJournal, applyInPrivateCopy, recoverInterrupted, checkApplyPreconditions, checkPatchScope, buildStartedJournal, executeAndVerify, rollbackApply (+ imageOf, matchesImage, normCase).

Secondo giro (CC misurata: translateConfinedResult 15, selectConfinedBackend 11, buildConfinedSpec 10): selectConfinedBackend -> checkBackendName + pinSandlock; buildConfinedSpec -> confinedSpecDefaults (cambia solo l'ordine delle chiavi JSON dello spec); translateConfinedResult -> tabella KILLED_STATES + normalConfinedResult. Messaggi e codici invariati.

Ordine delle operazioni, scrittura del journal, messaggi, codici e punti degli hooks (afterLock, afterStarted, afterGitApply) invariati. Nessun test aggiunto: i test esistenti restano la rete di sicurezza.
