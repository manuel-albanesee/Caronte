# 05_del_b — isolated-delivery.cjs lotto B

Funzioni di isolated-delivery.cjs da portare a CC<=9: freezeCandidate (33), validateReceipt (28), validateReviewReport (27), acquireRepoLock (20). Regole comuni: lingua italiana; comportamento osservabile INVARIATO (export, firme, messaggi di errore, codici di uscita); refactor test-first: se un ramo non e coperto aggiungi prima un test di caratterizzazione che passa sul codice attuale, poi estrai funzioni piccole con nomi parlanti (una decisione in un posto); ogni funzione dei lotti deve restare con complessita ciclomatica <= 9 misurata da `sh ~/.caronte/ub-tools/crapper/crapper --no-coverage <file>` (lo misura il coordinatore); nessuna nuova dipendenza; nessun file temporaneo lasciato; non toccare altri file.

Criterio: i test mirati passano (tests/isolated-delivery.test.cjs, tests/isolation-candidate.test.cjs); il coordinatore verifica CC con crapper e legge il diff.
