# Handoff 02_iso_a

Stato: tutte e cinque le funzioni rifattorizzate in isolation.cjs, nessun cambio di export/firme/messaggi. Nessun test aggiunto (i test esistenti sono la rete).

- hostTool: isValidToolName, pathInside, realOrSelf, taskkillPath, realFileOutside, findToolInPathDir.
- exportCommit: listExportEntries, assertEntryExportable, claimFoldedPath, claimParentDirs, assertNoExportCollisions, prepareEmptyDest, writeExportEntry.
- buildSandlockArgv: failSpec, assertSandlockPath, systemReadOnlyPaths, commandReadOnlyDir, visibleRootPaths, sandlockReadOnlyPaths, validMemoryMb, sandlockLimits, sandlockNetList.
- createSandlockAdapter: prepareSandlockRun, sandlockHostEnv, spawnSandlock, collectSandlockOutput, classifySandlockClose, startSandlockRun.
- createFakeBackend: installFakeGuard, spawnFakeChild, classifyFakeClose, startFakeRun (riusa collectSandlockOutput).

Seconda passata (CC misurata hostTool=10, startFakeRun=11): estratte searchToolInPath (da hostTool), makeFinisher e prepareFakeEnv (da startFakeRun).

Non misurata la CC con crapper (spetta al coordinatore).
