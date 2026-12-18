# Handoff 12_mut_iso

File: tests/mutants-iso.test.cjs (nuovo). isolation.cjs non modificato.

## Coperte (per gruppo, righe di isolation.cjs)
- git/export 192, 228: exportCommit su non-repo, submodule rifiutato.
- digestTree 300: ordine a-b < a.txt < a/z con hash indipendente.
- verifyScope 341: [], stringa, null, undefined, default.
- probe sandlock 450, 455, 470: backend-mancante, versione, probe-fallito.
- regole cwd 488, 489, 503, 513, 515: vuoto, trattino, relativo, nul, git-dir, etc, inesistente, non-directory, home/.claude (case sensitive).
- argv sandlock 589, 612, 622, 694, 699: layout, default, maxProcs, timeout, memoryMb, env, envAllow, TMPDIR, PATH vietato.
- esecuzione sandlock 710, 719, 729, 751, 774: PATH, stdin EOF, stdout/stderr, exit, confinamento, timeout 124, cancel 130.
- snapshotVerifiedBinary 668, 671, 680: illeggibile, impronta, copia privata, cleanup.
- backend fake 884, 899, 919, 922, 961: simulated, env, TEMP, timeout, cancel, probe, netAllow.
- launcher 979, 980, 987, 1005: probe, run spec incompleta, ruolo, spawn-fallito, tentativo-duplicato, cancel.

## Equivalenti / non osservabili
- 243 claimParentDirs i=1 -> 0: il nome vuoto non corrisponde mai.
- 300 comparatori a parita: i percorsi sono unici.
- 376 SystemRoot win32, 436 windowsHide taskkill, 448/468 windowsHide nei probe: senza effetto osservabile o solo win32.
- 528 slice(1)->slice(0): Number dell'intera stringa e NaN, nessun effetto.
- 568 e.specInvalid: il flag non e mai letto (Grep sul repo).
- 177 ramo taskkill win32: solo win32.

## Mancanti / non verificati
- 778/784 dettagli di errore dello spawn: con bin non eseguibile il probe fallisce prima, percorso non raggiungibile.
- 719/884 detached solo in parte.
- Elenco esatto dei sopravvissuti per riga mai visto: copertura per gruppo.
- Ipotesi non verificate: formato argv (-m <n>M, -P, -t, -w), TMPDIR= nell'argv, TEMP uguale a tmpDir.
- Test con script sh saltati su Windows (skip esplicito).
