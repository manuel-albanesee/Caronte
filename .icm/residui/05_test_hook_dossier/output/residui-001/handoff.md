# Handoff 05_test_hook_dossier

- C1: test (1b) in tests/isolation-enforce.test.cjs: non worker stdout vuoto, worker in errore deny, stdin non JSON e null deny. Il ramo fail-open su errore interno di un non worker non e forzabile da input (enforceWorker ritorna subito).
- C2: due test review in tests/isolation-candidate.test.cjs (simulated true con checks pass; simulated false senza test.json).
- C3: test regole ask in tests/routing.test.cjs (Bash e PowerShell per apply, enable, disable; nessun duplicato).
- C4: dossier aggiornato: binario sandlock MITIGATO, finding code review, consenso ask MITIGATO non verificato.
