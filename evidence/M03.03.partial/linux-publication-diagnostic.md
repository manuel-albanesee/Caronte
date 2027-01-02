# M03.03 — diagnosi pubblicazione Linux, parziale

Base 2fff4f6. CI PR87 run 52989040095, job 164066666463: il probe Z3 passa; il client del processo orchestratore riceve `FV_ADMISSION_BROKER_UNAVAILABLE` alla pubblicazione. Questo codice aggrega fallimenti di fiducia locale, connessione, autenticazione, registrar e builder; il log non distingue la causa. Il precedente test container del registro separato passa, ma usa una fixture differente.

La fixture ora esegue, dopo il diniego del peer worker, un calcolo diagnostico della stessa ammissione come UID worker con PATH e HOME sanitizzati del registrar. Non registra autorità, non cambia i controlli broker e lascia fallire il test con il codice e messaggio del builder. Un risultato positivo restringerebbe la ricerca alle altre fasi, non proverebbe da solo la pubblicazione. Per controllare successivamente è necessaria una nuova CI Linux del container.

Il calcolo baseline v3 usa `git hash-object -w` e `git write-tree`: una prova locale con database oggetti non scrivibile conferma che Git riesce per oggetti già presenti e fallisce per oggetti mancanti. Questo è un vincolo effettivo, non una causa dimostrata del caso CI, perché la preparazione può aver già creato gli oggetti. La prova locale del protocollo usa socketpair kernel e SO_PEERCRED reale, con registrar simulato; non equivale alla pubblicazione multi-UID in container.

Docker non disponibile localmente: pubblicazione, due modifiche successive su host autenticato e causa specifica dell'errore CI non verificati. La guardia di produzione resta chiusa, Windows rimane rinviato, nessuna certificazione M03.03.
