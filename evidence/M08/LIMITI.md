# M08 — prove locali preliminari

La fixture Linux verifica che i nuovi moduli siano distribuiti e include casi di rollback dell'isolamento. Il log completo registra anche i fallimenti: l'host non soddisfa i requisiti del percorso protetto, quindi non sono attestati i flussi di delega completi. La misura in local-measure.json riguarda soltanto validateWitness in processo, con 100 iterazioni di riscaldamento e 30 campioni: non è una misura del percorso caldo completo né un confronto con la baseline.

Restano aperti installazione e rollback su Windows, aggiornamento dalla revisione richiesta con policy host personalizzata, prova reale del kit installato, misure comparative, ciclo observe e pilota enforce. Il rollback non è stato eseguito su un progetto reale né è stato effettuato alcun rilascio.
