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
- La CI ha trovato una fixture incompleta in `tests/auto-update.test.cjs`: copia un elenco fisso di moduli e mancavano i tre nuovi. Aggiunti all'elenco, asserzioni invariate. Il test sta fuori dagli output della fase. In locale era saltato perché la copia del repository non aveva la storia completa; rifatto su un clone completo: 4 su 4.

## Mutator: sopravvissuti equivalenti
- `df1a555a76de`: il valore è un percorso non vuoto oppure manca.
- `874c1637b967`: nasconde soltanto la finestra su Windows.
- `c449cddd0e37`: il messaggio di errore non è mai vuoto.

## Lint: problemi precedenti rimasti
- `9cc6cc92161a3d15` (`auto-update.cjs`), `b92f771bcf35b88f` (`caronte.cjs`), `7f5db1369df70f82` (`install.cjs`): condizioni annidate in funzioni non cambiate da questa fase.
- `c3e4e1ef1453a1b6` (`tests/formal-tools.test.cjs`): parametro non usato in un sostituto di prova, senza effetto.

Dryer: 0 coppie toccate, 0 motivate, 157 non toccate, log a06ccfa394a3
