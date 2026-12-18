# Handoff 11_mut_deliv (qualita-001)

File: tests/mutants-deliv.test.cjs (nuovo). Nessun altro file di codice modificato.
Stato: round 3 aggiunto (8 test) dopo il check 2 verde (35 test). Il check 3 e lanciato una sola volta dopo questo handoff; il suo esito e nella consegna.

## Righe coperte da test
- freezeCandidate: 97, 108, 125 (parziale), 147 (ordine con 61 file), 148, 167, 169, 182, 189, 199
- runner confinato: 292, 312, 336, 344, 347 (extraEnv osservato nel figlio), 369, 376 (stdout/stderr/pid dopo timeout), 389, 392, 393 (pid > 0), 403, 409, 411, 423 (timeoutMs 0), 436, 440, 450, 462 (codice di uscita esatto)
- chiave, ricevuta, report: 480, 491 (firma oggetto con toString, firma non hex), 503, 516, 535, 538, 577, 583, 599
- lock: 648 (pid 1 vivo, solo POSIX), 649, 666, 668 (soglia 599999/600000/600001 con Date.now), 703
- applyCandidate: 766, 771, 784, 825, 883, 884, 950, 956 (rollback fallito con file gia alla preimmagine), 957, 958

## Equivalenti o non coperte (motivo)
- 24, 28: cache e cleanup di uscita della config git vuota, best effort, non osservabili (equivalenti).
- 42, 48, 51, 56: opzioni di gitRaw (limite buffer, buffer vuoto, windowsHide, testo errore); servirebbero un git finto o output enorme. Non coperte.
- 147 `<` -> `=<` e `0`->`1`: i percorsi sono unici, quindi non osservabili (equivalenti).
- 246, 430, 804: rmSync best effort (equivalenti).
- 264, 266: deriveVerifyCopy (recursive, maschera chmod), solo POSIX; non coperte.
- 346, 348: envAllow e visibleRoots non osservabili con il backend fake (visibleRoots serve solo a sandlock). Non coperte.
- 401: category/detail di un BLOCCATO dal runner non producibili senza backend reale. Non coperta.
- 414: richiede output non JSON del runner con stderr lungo. Non coperta.
- 672, 687, 690, 699, 709: sostituzione del lock in corsa, raggiungibili solo con processi concorrenti. Non coperte.
- 761: normCase minuscolo solo su win32; non coperta su POSIX.
- 838: ID gia validati da validateReceipt, irraggiungibile (equivalente).
- 125: il ramo di tipo diverso non e verificato.

## Non verificato
Punteggio del mutator non rimisurato dopo il round 3.
