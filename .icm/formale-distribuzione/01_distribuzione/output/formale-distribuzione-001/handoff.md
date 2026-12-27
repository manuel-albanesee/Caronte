# Handoff 01_distribuzione (formale-distribuzione-001)

## Esito
Completata. `caronte install-project` e `caronte update` installano TLA+ e Z3 nelle versioni fissate. Nuovo comando `caronte rollback [<backup>] [--dry-run]`.

## Criteri coperti
- F09 T19: doppia installazione, aggiornamento con configurazione personale, ripristino e suoi rifiuti, installazione senza rete.
- F09 T21: telemetria guasta, disco pieno, testo riservato assente dai registri.
- T22: scenario A, B, C dal kit installato, con un processo nuovo a ogni passo, un controllo per ciascuna delle undici proprietà.

## Log azioni e motivi
- Il ripristino controlla tutto prima di scrivere e non ha un'opzione per forzarlo: potrebbe cancellare modifiche dell'utente.
- Nessun hook scarica strumenti.
- Lo scenario ha trovato un errore del ripristino (il file di blocco scambiato per un backup), corretto prima della consegna.
- Il ricontrollo prima di ogni delega è spiegato in `docs/Caronte_Formale.md`, non in CONSEGNA.md: è una regola del codice, non un passo in più per chi coordina.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.
- `install.cjs` diviso in funzioni piccole e `caronte update` spostato in `update-cli.cjs`, per restare sotto il limite di complessità; `install()` resta com'era.
- Il primo giro del mutator ha mostrato quattro casi non provati (versione di Node, backup mancante, nome del backup, avanzamento assente): aggiunti quattro test.

## Mutator: sopravvissuti equivalenti
- `5357dc405973`: il valore è un percorso non vuoto oppure manca.
- `874c1637b967`: nasconde soltanto la finestra su Windows.
- `c449cddd0e37`: il messaggio di errore non è mai vuoto.

Dryer: 0 coppie toccate, 0 motivate, 134 non toccate, log 91451cdaea43
