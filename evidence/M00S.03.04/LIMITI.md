# Stato della prova

Criterio M00S.03 non ancora dimostrato end-to-end: la prova usa Z3 4.13.3 autentico e verificato tramite `locateZ3`, solve reale con testimone validato e un callback esplicito che applica `assertEffect` con policy v2 di prova caricata da file tramite `loadPolicy`. Il diniego con policy mancante viene verificato esplicitamente. Esercita transizioni reali dello stato ma non dimostra l'autorizzazione tramite `checkEffect`, hook e host attendibile. Non attesta un client live.

La prova isola il filesystem con bwrap, copia i tool in una directory temporanea, scollega e ripristina solo la copia. Mostra lettura ammessa, diniego della nuova operazione, conservazione dell'operazione in corso, diniego del vecchio grant dopo ripristino, drain e nuova generazione. Non modifica l'installazione di partenza.

Per completare il criterio serve un ambiente Linux effimero con due UID distinti contemporaneamente mappati, un amministratore separato dal worker, possibilità di installare il kit sotto `/etc/caronte/formal` e usare la guardia reale. Qui la mappatura bwrap disponibile contiene un solo UID; inoltre la creazione del namespace di rete fallisce con `Operation not permitted`. La prova riuscita non effettua chiamate di rete, ma non rivendica isolamento di rete. La fase ICM rimane aperta: non è stata prodotta una ricevuta di successo.
