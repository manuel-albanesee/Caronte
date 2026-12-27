# Emendamenti alla decisione (verificati dal coordinatore sugli strumenti veri, 27/12/2026)

Dove differiscono dalla decisione valgono questi.

- [E1] `tools/static-analysis/` esiste su questo ramo (PR A, B1, B2). I nomi veri: `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`; quelli nuovi sono `ruff-baseline.json` e `ruff-exceptions.json` nella stessa cartella.
- [E2] Niente `MODE` avviso/blocco. L'utente ha già deciso: prima misura su Caronte, poi blocco dei soli problemi nuovi. La misura si fa in questa PR (13 problemi in 6 file .py, tutti in cartelle con altri usi); Ruff blocca i problemi nuovi come ESLint.
- [E3] Ricevuta di lint: `quality.lint` resta la voce ESLint con la stessa forma. Per Ruff una seconda chiave `quality.lintPython`, stessa forma (12 campi). `attempts.cjs` legge anche quella.
- [E4] crapper ha `--use-existing-coverage` e legge `target/coverage/python/lcov.info`; mutator imposta già PYTHONDONTWRITEBYTECODE. Verificato nel sorgente. Va usata la stessa opzione anche per crapper, così non arriva mai al ramo che installa pacchetti.
- [E5] Tutti i codici Ruff elencati esistono nella 0.16.9.
- [E6] `pip install --target` mette l'eseguibile in `<dir>/bin/ruff` su Linux; su Windows cercare `bin/ruff.exe` e `Scripts/ruff.exe`.
- [E7] Hash delle wheel di ruff 0.16.9 in `hashes.txt` (sette piattaforme).
- [E8] Modelli formali nella forma già usata: `formal/suites/py-quality.json` e `formal/py-quality/` (properties, findings, cases, expected, queries.cjs, tla/), eseguiti da `node formal/gate.cjs --suite formal/suites/py-quality.json`, con un passo nel lavoro `formal` della CI. Niente script Python con z3. Modelli: T01 installazione concorrente e check (TLA+), T02 verdetto del lint e della ricevuta pytest (Z3).
- [E9] La cartella `tests/fixtures` non serve: i progetti di prova sono temporanei.
- [E10] CI: il lavoro `lint` installa anche ruff e controlla i .py cambiati. I test con pytest vero si saltano con motivo se manca il modulo `coverage`; nel lavoro `test` non si installa nulla.
- [E11] `python` nel testCommand è solo un nome canonico; l'eseguibile vero è quello trovato da `pythonFor`. Il comando per il mutator usa il percorso vero, relativo alla radice se sta nel progetto.
