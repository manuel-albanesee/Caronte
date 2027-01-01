# M01 — stato e limiti

M01.04 è completata per il percorso verificato: il gate pubblica dopo il solve una sola soluzione per revisione e le gare convergono sul testimone vincitore. Il riferimento attraversa il contesto ICM fino all'autorizzazione; le premesse vengono ricontrollate e il task congelato prima del grant. In caso di errore il congelamento rimane prudenzialmente attivo. I risultati e i comandi sono nelle ricevute M01.04.01–04.

Dopo le modifiche, le quattro fasi di `.icm/m01-profili` e le quattro di `.icm/m01-schedule` sono state rieseguite con le rispettive verifiche dichiarate. Entrambi gli status indicano otto ricevute attuali complessive. La suite M01.04.04 registra 110 test superati senza skip; usa Z3 reale e include una gara fra gate con risposte del solver simulate.

Il congelamento e i lock coordinano i processi Caronte; non impediscono modifiche al filesystem da processi esterni. M01 non prova ancora la corrispondenza del profilo richiesto con il testimone né il ciclo completo di revoca, contabilità e recupero: tali verifiche appartengono alle fasi successive. Nessuna distribuzione o pubblicazione è stata effettuata.
