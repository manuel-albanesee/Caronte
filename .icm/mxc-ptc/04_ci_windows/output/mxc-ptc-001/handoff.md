# Handoff 04_ci_windows

- Azione: in tests/ub-quality.test.cjs il test "--run esegue i tool con cwd nella radice del progetto" ha `{ skip: process.platform === 'win32' ? 'tool finti POSIX (#!/bin/sh)' : false }`. Motivo: tool finti shell non eseguibili su Windows (1 !== 0 in CI).
- Verifica altri test del file: gli unici percorsi con `/` ('/t', '/r') sono in buildPlan puro, senza filesystem; nessun altro script shell. Nessuna modifica a ub-quality.cjs.
- Azione: docs/Caronte_Esito_Test_MXC.md, nuova sezione "Esito CI GitHub Actions (windows-latest)" e riga "Esito Windows" corretta (sonda saltata per PSEC; host con PSEC DA ESEGUIRE).
- Verifica: su Linux non si può rendere rosso il test su Windows; verificato che su Linux skip valutato a false (test ancora eseguito e verde) e che la condizione è la stessa dell'API node:test.
- Nessun workflow creato, nessun altro file toccato.
