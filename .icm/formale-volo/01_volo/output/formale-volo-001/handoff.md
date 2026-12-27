# Handoff 01_volo (formale-volo-001)

## Esito
Completata. Ogni strumento di modifica o shell di un worker viene registrato come operazione in volo prima del permesso e tolto alla sua conclusione. Le operazioni stanno in `active.json`, sotto lo stesso lock della delega.

## Criteri coperti
- F08 T07: registrazione prima del permesso, conclusione tolta una volta, duplicati e fallimenti tardivi ignorati, diniego dell'utente, operazioni parallele concluse fuori ordine, conclusione persa riconciliata a fine worker, matcher degli hook, costo.
- F02 T20: riavvio con delega legata e journal troncato, nessun nuovo legame; il vecchio worker resta negato.

## Log azioni e motivi
- Un evento di fine perso non blocca il worker: la fine del worker riconcilia. Il tetto è di 64 operazioni aperte.
- La fine del worker non chiude la delega: un worker ripreso può continuare.
- Diverso dalla decisione: la registrazione dei processi con pid è nella PR 9, insieme a chi la usa (il drenaggio).
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `d5cc4eccc712`, `5424bb79a722`: il valore è un oggetto oppure manca, quindi `??` e `||` coincidono.
- `fa82e51a1615`: senza `agent_id` o `tool_use_id` anche la ricerca successiva risponde falso.
- `f330b0bff7d6`: la chiamata sta in un `try` che ignora l'errore: senza funzione il risultato è lo stesso.

Dryer: 0 coppie toccate, 0 motivate, 115 non toccate, log 2eabc5018326
