# Handoff 08_toctou

Modificati: isolation.cjs (snapshotVerifiedBinary, writePrivateCopy, readCopyBytes, sha256Hex, noopSnapshot; createSandlockAdapter con opzione afterVerify; startSandlockRun senza ricalcolo; rimossa checkPinnedBinary), tests/isolation-toctou.test.cjs (nuovo).

Il binario sandlock con sha fissato viene letto una volta, verificato, copiato in cartella privata (0700, file 0500), ricontrollato; probe e spawn eseguono la copia, rimossa in ogni esito. Senza expectedSha256 nessuna copia.

Residuo: lo stesso utente puo manomettere la cartella privata (fuori dal modello di minaccia).
Test mirati: tests/isolation-toctou.test.cjs, tests/isolation.test.cjs. Su win32 i test che eseguono il finto binario sono saltati.
Rifinitura: closure di createSandlockAdapter estratte in takeSnapshot, probeSnap, probeWithSnapshot, runWithSnapshot (CC adapter ridotta).
