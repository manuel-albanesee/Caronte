# Handoff fase 03_misura

## Log azioni e motivi
- Letto il contratto della fase e il manifest: l'output richiesto è `misura.md` più questo handoff, con verify su Soglia, Decisione e byte.
- Scritto `misura.md` con i risultati raccolti dall'orchestratore (script deterministico su `ca45937`, due esecuzioni identiche), perché i worker non possono lanciare comandi.
- Inclusa tabella per compito con controllo a lookup singolo: il runner non conviene (-137,5%), come previsto.
- Decisione: mediana 68,3% sopra la soglia del 20%, si prosegue con la fase 04; riportata la conferma «per il momento» dell'utente e il diritto di rivalutare.
- Riportati limiti della misura e tre osservazioni (costo nel budget del fan-out, assenza di un'operazione di unione, riduzione minore del compito 1) per la rivalutazione.

## Orchestratore
- Misura eseguita dall'orchestratore (script in scratchpad, fuori dal repository); i numeri di `misura.md` coincidono con `risultati.json`.
- Diff letto: due file nuovi, nessun altro cambiamento. Check ICM 03_misura: pass.
- Nessun codice, quindi niente tool di qualità: la fase produce solo documentazione.
