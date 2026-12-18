# 06_cli_a — isolate-cli.cjs lotto A

Funzioni di isolate-cli.cjs da portare a CC<=9: cmdEnable (40), cmdRun (24), validateSpec (22), cmdStatus (20). cmdEnable ripristina i settings se lo sha cambia: preserva ordine e rollback. Regole comuni: lingua italiana; comportamento osservabile INVARIATO (export, firme, messaggi di errore, codici di uscita); refactor test-first: se un ramo non e coperto aggiungi prima un test di caratterizzazione che passa sul codice attuale, poi estrai funzioni piccole con nomi parlanti (una decisione in un posto); ogni funzione dei lotti deve restare con complessita ciclomatica <= 9 misurata da `sh ~/.caronte/ub-tools/crapper/crapper --no-coverage <file>` (lo misura il coordinatore); nessuna nuova dipendenza; nessun file temporaneo lasciato; non toccare altri file.

Criterio: i test mirati passano (tests/isolate-cli.test.cjs); il coordinatore verifica CC con crapper e legge il diff.
