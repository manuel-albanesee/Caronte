# M03.01.04

La lettura controlla il registro e il runtime protetti, confronta il digest dell’evento e ricostruisce il certificato usando i riferimenti attestati nel registro. Un test locale confronta campo per campo il certificato e una copia invariata con un secondo run dotato di soluzione valida. Un test di state.authorize con registro simulato rifiuta run e digest richiesta diversi; la prova reale del nuovo record è predisposta nel container, ma non eseguita qui.

Limiti: la provenienza dell’evento non è autenticata dal percorso hook, che non invoca il registrante né usa il certificato. L’integrazione reale resta pendente. La rilettura di un grant schema 3 senza contesto fallisce chiusa; la propagazione del contesto nel ciclo di vita appartiene a M03.02. ACL Windows non verificate.
