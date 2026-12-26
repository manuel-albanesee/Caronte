# Handoff 03_tools

Stato: completato. File di test: tests/formal-baseline-tools.test.cjs (8 test: 7 knownDefect + coerenza D8).
Solo test, nessuna logica di prodotto: crapper e mutator non si applicano (quality-receipt esclude tests/).

## Scenari per id (precondizioni con assert, proprieta' corretta con check)
- R4: root Git con p.txt, store file_stats via createSession/dispatch (process.chdir nella root, ripristinato in finally; store e cache puliti). Link provato con trySymlink prima di knownDefect. Precondizioni: store ok, handle leggibile, lettura nuova dopo il link esterno vede data [] (non un errore: osservato cosi'). Proprieta': get dell'handle vecchio e' un errore. Oggi resta leggibile.
- R5: run ICM temporaneo a una fase, check pass, poi modifica di policy.json: valid(...).ok deve essere false.
- R6a: policy reale con maxReads 100 strict, due record calls.jsonl con stesso at: reads deve salire anche alla seconda (precondizione: prima chiamata conta 1).
- R6b: policy.json = x con env strict: la Read deve essere deny (precondizione: ok con policy valida).
- R7a: dopo activate cambia policy.json: impronta diversa e stop con decision diversa da block. Orario fisso 2026-12-26T12:00:00Z.
- R7b: ap.main(['stop', sessione]) dentro interleaveRead sulla lettura del transcript durante onStop: stato finale diverso da on.
- R7c: file non tracciato: fingerprint.clean deve essere false (precondizione: true su repo pulito).
- D8: readdirSync su tests/, regex /^formal-baseline-.*\.test\.cjs$/, id estratti confrontati con findings().

## Log azioni e motivi
- Letti contratto, decisione/fatti indicati, sorgenti citati. Nessun child_process (D4): Git via gitRepo dell'helper.
- Adattamento R4: la lettura nuova dopo il link non da' errore ma data vuoto; la precondizione e' stata aggiornata di conseguenza.

## Comandi
- node --test tests/formal-baseline-tools.test.cjs: 8 pass, 0 fail, 0 skipped.
- Verify di fase (sola lettura): exit 0, "verify 03_tools: ok", 28 pass, 0 fail, 0 skipped, in entrambi gli env.
