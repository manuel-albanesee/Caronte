# Handoff 01_lean (formale-lean-001)

## Esito
Completata. Prova in Lean 4 del registro del budget: nessuna sequenza di operazioni, di qualunque lunghezza, rompe gli invarianti.

## Criteri coperti
- F07 T17: 1.917 passi stampati dal modello danno lo stesso risultato sul codice.
- Nessun passaggio saltato e nessun assioma aggiunto; la versione di Lean è fissata.

## Log azioni e motivi
- Solo il nucleo di Lean: nessuna libreria da scaricare e compilazione in pochi secondi.
- La prova ha trovato un errore nell'adozione dei consumi, corretto nella PR 16.
- Restano ai test: messaggi doppi, disco e lock, tempo di grazia, numeri oltre 2^53.
- L'archivio di Lean ha l'impronta fissata; il job CI `lean` gira solo su Ubuntu.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `d55ee86d901d`: limite di output della compilazione: i test usano un Lean finto, il caso vero gira nel job lean della CI.
- `b95e34fe1ac5`: windowsHide riguarda solo la finestra su Windows.

Dryer: 0 coppie toccate, 0 motivate, 134 non toccate, log 806fad45c0da
