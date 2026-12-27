# Handoff 01_apply (formale-apply-001)

## Esito
Completata. L'applicazione di un candidato isolato è legata al tentativo, alla policy, ai criteri e all'insieme di test con cui è stato revisionato.

## Criteri coperti
- F06 T14: patch, ricevuta, report o criteri di un altro tentativo; policy cambiata durante l'attesa.
- F06 T15: arresto in ogni punto, una sola applicazione, file estranei intatti.
- F06 T16: conferma omessa, revisore uguale al worker, ricevuta simulata.
- F06 T31: prove vecchie ripetute; un esito storico non chiude una fase ICM.

## Log azioni e motivi
- Un campo mancante nelle prove vecchie avvisa in osservazione e nega in enforce; un valore diverso nega sempre.
- L'esito della fase si ricava solo dalla sua ricevuta ICM.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `5dcb72c3bc4d`: rimozione di una cartella temporanea: force cambia solo il caso della cartella già assente.
- `be6f77be3be6`: rimozione di una cartella temporanea: force cambia solo il caso della cartella già assente.
- `cf4415f5e0b6`: rimozione di una cartella temporanea: force cambia solo il caso della cartella già assente.
- `08062857041b`: l'impronta è un testo non vuoto o manca, quindi ?? e || coincidono.

## Dryer: coppie toccate
- `2e5f45a2dc53`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `07038abffe0b`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `de4b94b9cab3`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `529b9bc8f726`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `d0c98a493459`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `992d4066cf86`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `1e194412caf0`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.
- `6cb5bfc5d544`: piccoli aiuti di test in suite indipendenti, unirli legherebbe prove diverse.

Dryer: 8 coppie toccate, 8 motivate, 121 non toccate, log 765e87ec0c01
