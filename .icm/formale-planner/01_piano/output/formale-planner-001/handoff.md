# Handoff 01_piano (formale-planner-001)

## Esito
Completata. Formato del piano (`plan.dag.json`), piano ricavato dal manifest quando manca, traduzione in vincoli e validatore indipendente della soluzione.

## Criteri coperti
- F01 T18: ogni campo sbagliato, duplicati, riferimenti mancanti, cicli, soluzioni sbagliate.
- F07 T18: budget e costi nel piano.

## Log azioni e motivi
- Nessun nome del piano entra nel testo per Z3: i vincoli usano nomi generati.
- L'enumerazione esaustiva sta solo nei test, separata dal codice distribuito.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `fd9f8abb4ba3`: il profilo, se presente, è un testo non vuoto.
- `894ec514ae97`: l'orizzonte dichiarato è almeno 1.
- `eaa8ddaffdf6`: il valore è un oggetto oppure manca.
- `38ad3631826e`: il valore è un oggetto oppure null.
- `02f5b645f494`: il valore è un oggetto oppure manca.

Dryer: 0 coppie toccate, 0 motivate, 134 non toccate, log 2cb6a760460a
