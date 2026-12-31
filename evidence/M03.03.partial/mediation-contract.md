# M03.03.04 — contratto sperimentale di mediazione

`worker-mediation-contract.cjs` è una classificazione pura e scollegata dal runtime: non apre socket, non autentica processi e non concede permessi. I test forniscono deliberatamente UID, assegnazioni e grant simulati. Il risultato `FV_MEDIATION_CANDIDATE` non è una prova di autorizzazione, né una prova che sia intervenuto l'hook.

Il modello richiede un UID worker dedicato, distinto dall'UID orchestratore, e una sola assegnazione protetta per ogni UID e grant/generazione. Verifica grant v3 legato, digest della decisione, agent, generazione, revisione, ID operazione, strumento Edit/Write e percorso esatto; rifiuta shell, campi estranei, ripetizioni in volo e `complete` senza operazione registrata. Non accetta l'ID agent dall'intento del worker.

I prerequisiti assenti impediscono di collegarlo alla produzione:

- L'attuale broker usa un UID worker condiviso: SO_PEERCRED identifica il principal OS, non il singolo agent o il suo hook. Occorre un'assegnazione protetta e autenticata con un principal dedicato, e un meccanismo che distingua realmente l'hook dal processo worker. Un JSON che dichiari agent o hook non fornisce questa prova.
- Serve un servizio host che legga UID dal kernel e mapping da registro amministrativo, quindi deleghi le transizioni al principal orchestratore non privilegiato. Root non deve eseguire codice del repository.
- La classificazione lessicale dei percorsi non controlla symlink, rename, hard link, contenuto o effettiva esecuzione dello strumento; occorre enforcement filesystem e controllo dell'operazione effettiva. Un percorso testuale ammesso non è una capacità filesystem.
- Il legame iniziale del worker, il recupero dei messaggi, l'idempotenza e i casi di interruzione non sono implementati; `complete` non attesta successo dell'operazione.
- La fixture Docker di pubblicazione è ancora in attesa di risultato CI. L'API di produzione rimane fail-closed e il worker non riceve accesso in scrittura allo stato.
