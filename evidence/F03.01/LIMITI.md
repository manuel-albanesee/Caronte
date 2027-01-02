# F03.01: ambito e limiti

StrategyV1 è un catalogo locale chiuso, con due varianti di prenotazione e una di intervallo. La seconda variante di prenotazione ha lo stesso predicato di riferimento: serve a esercitare il ranking, non rappresenta una diversa prova o un generatore. Le precondizioni vengono controllate quando si valuta un input; la selezione filtra per dominio dichiarato e policy locale. La lista effettiva è restituita al chiamante, che deve conservarla se desidera una traccia persistente.

FSR: il repository contiene la registrazione MCP in fsr-mcp.cjs, non un client di ricerca invocabile direttamente dal catalogo. I test forniscono liste simulate di ID, senza rete o server FSR; non attestano una ricerca FSR reale. La mancanza di risultati e l'assenza del servizio sono distinte: lista vuota produce nessun candidato, assenza (null/undefined) esegue scansione locale. L'eventuale chiamante deve passare solo ID, e segnalare l'indisponibilità omettendo la lista. Una lista malformata è respinta.

Z3 reale controlla che mutanti con disuguaglianza stretta abbiano controesempi al confine, non certifica l'equivalenza dell'implementazione JavaScript: tale legame è lavoro successivo. Non si dichiara prova ricontrollata. M03 e M04 rimangono parziali; nessuna attivazione in produzione né autorizzazione di scritture protette deriva da questa modifica.
