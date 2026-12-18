# Handoff 11_dossier_evidenze (residui-001)

- Perimetro: docs/Caronte_Dossier_Accettazione_Isolamento.md (solo questo file di documentazione toccato).
- Evidenza aggiunta: Node 22.24.0 con Sandlock 0.9.2 reale in WSL2 (Ubuntu 24.04, kernel 6.18.58.1, Landlock ABI v7), 2026-12-18. `sandlock check` Status OK. Suite isolamento su 3408cf9: 223 test, 219 pass, 3 fail (corretti in fase 10 con pinSandlock), 1 skip; dopo correzione wiring + delivery: 75 pass, 0 fail, 0 skip.
- Limiti dichiarati: un solo host (WSL2); suite completa WSL non rieseguita dopo la correzione; nessuna CI con Sandlock reale; TOCTOU sha/exec APERTO.
- V18 (pilota): resta NON ATTESTATO, nessun pilota eseguito.
- Nota di processo (c2): ub-mode installato (~/.caronte/ub-tools, Windows venv 3.13 con giunzione .venv/bin -> Scripts; WSL venv Linux). crapper --no-coverage su file di isolamento: complessita alta oltre CRAP<10 (applyCandidate 64, confinedSpawnSync 50, cmdEnable 40, freezeCandidate 33, buildSandlockArgv 31, hostTool 28, createSandlockAdapter 28, insecureBinaryReason 18), refactoring NON eseguito; dryer e mutator NON eseguiti su questi file. Difetto noto: tools/ub-quality/ub-quality.cjs --run non lancia gli script sh su Windows e non segnala l'errore (da correggere). Pilota V18 non eseguito: prompt in C:\git\TEST\PROMPT_PILOTA_V18.md (fuori repo).
- Nessun codice modificato.
