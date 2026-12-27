# Handoff 03_spotbugs

Dryer: 7 coppie toccate, 7 motivate, 166 non toccate, log eaabded17afb

## Esito
SpotBugs integrato nell'analisi statica. 67 test mirati passano, con SpotBugs vero (non simulato).

## Criteri di accettazione
- Passano i test di `tests/spotbugs-lint.test.cjs`, `tests/lint-tools.test.cjs`, `tests/lint-compare.test.cjs`, `tests/lint-receipt.test.cjs`, `tests/lint.test.cjs`, `tests/ruff-lint.test.cjs`: soddisfatto.
- Il verify della fase e la ricevuta restano all'orchestratore.

## Log di azioni e motivi
- Nuovi file: spotbugs-rules.cjs e spotbugs-runner.cjs.
- lint-tools.cjs: installazione di SpotBugs; con CARONTE_SPOTBUGS_ZIP si usa un archivio locale e si evita il download.
- analyzers.cjs: SpotBugs lavora sul bytecode, quindi serve la compilazione; l'identità di un problema è per membro (classe e metodo), non per riga.
- lint.cjs: l'id di un problema non contiene la riga, così spostare il codice non crea falsi problemi nuovi; il confronto avviene a multinsieme, per contare le ripetizioni.
- lint-compare.cjs: l'elenco dei file si legge dalla revisione base.
- lint-backlog.cjs: il taglio del debito usa il multinsieme.
- lint-receipt.cjs: aggiunto lintJava.
- Modifiche ai test esistenti (lint, lint-tools, ruff-lint) solo per gli id senza riga, senza ridurre asserzioni.

## Mutanti
Nessun sopravvissuto. Un test usa una copia dello zip di SpotBugs: con l originale un mutante lo cancellava.

## Duplicazioni motivate
- 0916919b7e57: aiuto di prova che costruisce il contesto della ricevuta, legato ai campi del proprio analizzatore.
- 4cd26a6c2032: lettura di stdin nel processo figlio autonomo, ogni analizzatore si avvia senza caricare gli altri.
- 403b79a648fc: lettura di stdin nel processo figlio autonomo, ogni analizzatore si avvia senza caricare gli altri.
- 227888b4356f: chiusura del processo figlio autonomo, stessa ragione della lettura di stdin.
- 3e7f9d519e2e: aiuto di prova di cinque righe per la cartella temporanea, i test restano indipendenti.
- aeed9b6b3c60: aiuto di prova di cinque righe per la cartella temporanea, i test restano indipendenti.
- 50de75f93c16: aiuto di prova di cinque righe per la cartella temporanea, i test restano indipendenti.

## Mutante equivalente
- 377ecf3b905d: in `buildSpotbugsPart` l'opzione `force: true` di `fs.rmSync` conta solo se il file manca. Qui lo zip esiste sempre: ne è appena stata letta l'impronta e `jar` lo ha aperto.
