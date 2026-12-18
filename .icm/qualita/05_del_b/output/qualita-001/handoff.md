# Handoff 05_del_b

File toccato: isolated-delivery.cjs (nessun test aggiunto: i test esistenti coprono i rami; comportamento invariato).

- freezeCandidate: estratte assertNoSecretsOrHardlinks, modeOnlyChanges, collectChanged, checkChangedSet, assertRegularFiles, shaOfFile, fileEntry, buildFileEntries. CC stimata: freezeCandidate ~6, fileEntry ~7.
- validateReceipt: tabella RECEIPT_RULES (ordine preservato) + receiptTestReasons + isHexDigest. CC stimata: validateReceipt ~3.
- validateReviewReport: tabella REPORT_RULES + criteriaListReasons + criterionReasons. CC stimata: ~4.
- acquireRepoLock: createLockFile, readLockHolder, isStaleHolder, sameHolder, tryUnlink, restoreLock, reclaimStaleLock, lockBusy. CC stimata: ~6.
- Seconda passata (crapper: receiptTestReasons=11, criteriaListReasons=10): estratte testEntryReasons, ranAtLeastOne, verdictConsistencyReasons; receiptTestReasons ~3, criteriaListReasons ~6.
- Messaggi, ordine dei controlli e semantica stale/timeout invariati.
