# Handoff fase 11 hardening residui (finale)

## File modificati
- isolated-delivery.cjs (A, B, C, D, G)
- isolation.cjs (E)
- tests/isolated-delivery.test.cjs, tests/isolation.test.cjs (in corso)

## Stato test
node --test tests/isolated-delivery.test.cjs tests/isolation.test.cjs tests/isolation-wiring.test.cjs tests/isolate-cli.test.cjs: 100 pass, 0 fail. Suite completa non eseguita.

Test aggiornati (motivo): V14 concorrenti ora categoria lock-attivo (G); V14 lock stantio usa timestamp vecchio di 1h (G); V16 .gitattributes richiede anche allowProtected esatto (B); minimalEnv: PATH non piu assente ma costruito dall'host (E).
Test nuovi: A (2), B (2), C, D, G, E (uno per punto).

## Scelte
- A: settingsAllowFake legge solo opts.projectDir o CLAUDE_PROJECT_DIR (realpath), mai cwd.
- B: denylist condivisa freeze/apply; file protetto ammesso solo con allowedWrite esatto + allowProtected esatto.
- C: simulated nel payload firmato; categoria ricevuta-simulata salvo allowSimulated.
- D: key, patchDigest, candidateDigest (HEX64) obbligatori.
- E: FORBIDDEN esteso anche alla allow list; PATH di sistema assoluto costruito dall'host.
- G: lock stantio solo se PID morto e eta > 10 minuti; altrimenti BLOCCATO lock-attivo.

## Chiuso
A, B, C, D, E, G con test di regressione; F verificato.

## Residui
- F: isolated-delivery.cjs richiede solo ./isolation.cjs (nessun altro require relativo); DIGEST_FILES del guard non modificato, decide il coordinatore.
- Digest del modulo e settings scritti dallo stesso canale.
- Un worker non confinato con lo stesso utente puo leggere host.key.
