# Decisione: motivi dei fallimenti del gate formale (27/12/2026)
Contesto: nella CI Windows il gate è uscito con 1 due volte senza motivo leggibile; gli errori sui risultati dei test finivano solo nel JSON e di un test fallito si vedeva solo il nome.
File (li scrive il worker): formal/test-reporter.cjs, formal/lib/coverage.cjs, formal/gate.cjs; tests/formal-gate.test.cjs, tests/formal-coverage.test.cjs.
- formal/test-reporter.cjs: ai soli test falliti aggiunge `error`, la prima riga del messaggio (della causa se c'è), al massimo 300 caratteri. I test passati restano senza `error`.
- formal/lib/coverage.cjs: accanto al nome di un test fallito mette `error` tra parentesi.
- formal/gate.cjs: stampa ogni errore di indicizzazione dei risultati dei test come `risultati dei test non validi: <errore>`, al massimo 300 caratteri, prima della riga finale.
- Esiti ed exit code non cambiano.
Criteri: tests/formal-gate.test.cjs, tests/formal-coverage.test.cjs, tests/formal-judge.test.cjs verdi; CRAP sotto 10; mutanti uccisi o motivati.
Nota: il codice è già scritto e provato fuori dal repository.
