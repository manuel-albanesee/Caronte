# Decisione: test che uccidono pid riassegnati e limiti di tempo stretti su Windows (27/12/2026)
Sintomo: dalla PR 9 (che ha introdotto tests/drain.test.cjs) la CI Windows ha visto 4 volte un comando git
(rev-parse, cat-file) uscire con errore e stderr vuoto, sempre in file di test in parallelo a drain
(grant-concurrency, delivery-check, apply-binding). Su Ubuntu mai.
Causa (dalla lettura del codice): a fine file drain.test.cjs chiamava process.kill(pid) su figli già terminati.
Windows riassegna subito i numeri di processo e Node su Windows termina il processo con codice 1 senza messaggio:
lo stesso sintomo. Il codice di prodotto non ha il difetto: state.cjs ferma un processo solo se il suo istante
di avvio coincide (sameProcess).
Scartata: ripetere automaticamente i comandi git, perché nasconderebbe la causa.
File (li scrive il worker, solo test):
- tests/drain.test.cjs: child.kill() sull'oggetto del figlio invece di process.kill(pid); dopo l'uscita non fa nulla.
- tests/supervise.test.cjs: stessa correzione nell'helper (test solo POSIX, per coerenza).
- tests/ptc-local.test.cjs: scadenza 100 ms, più corta dell'avvio del worker, portata a 2000 ms.
- tests/auto-update.test.cjs: limite di 15 s per comando, superato dal clone locale, portato a 60 s.
Asserzioni invariate in tutti e quattro i file; nessun file di prodotto modificato.
Criteri: i quattro test verdi con
`node --test tests/drain.test.cjs tests/supervise.test.cjs tests/ptc-local.test.cjs tests/auto-update.test.cjs`;
le pulizie dei figli con oggetto ChildProcess (spawned, child, first.child, helper) usano child.kill();
killQuiet resta solo per i gruppi (-pid) e i processi senza oggetto ChildProcess.
Nessuna ricevuta di qualità: la fase modifica solo test (niente crapper né mutator su codice di prodotto).
Nota: le versioni preparate fuori dal repository sono già nel working tree (identiche, git diff: 4 file, +9/-8).
