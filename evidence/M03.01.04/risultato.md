# M03.01.04

Il percorso delivery.authorize per deleghe con schedule invoca un client del broker prima della prenotazione. Il broker ricava l’UID del peer dal kernel, verifica la separazione fra principal, e attesta nel registro l’impronta dell’evento e i riferimenti host; il worker non fornisce token o variabili di autorità. Il test locale copre framing, rifiuto per UID non autorizzato e replay, con registrante simulato. Una fixture Docker predispone le prove con principal distinti e contesto alterato.

La prova Docker del nuovo broker è pendente. L’installazione amministrativa deve attribuire un UID esclusivo al processo che riceve gli eventi della piattaforma e un UID distinto al worker; qualsiasi altro processo con il principal dell’orchestratore avrebbe la stessa autorità. Il broker va installato in runtime root-owned e avviato con Python isolato (-I), configurazione protetta e privilegi amministrativi. Non è stato installato o avviato qui. La verifica della sorgente dell’evento dipende da tale separazione OS; stdin o env del worker non sono sufficienti.

Anche dopo una pre-verifica positiva il percorso con schedule nega FV_ADMISSION_GRANT_UNAVAILABLE: M03.02 deve propagare il contesto nel ciclo di vita del grant. La rivalidazione degli input prima dell’uso resta in M03.03. Il percorso legacy senza schedule non acquisisce certificato. Windows/ACL non implementati.

La suite mirata esclude dispatch-divergences.test.cjs: i suoi tre test falliscono con FV_PROFILE_CATALOG anche su un archivio pulito del commit precedente.
