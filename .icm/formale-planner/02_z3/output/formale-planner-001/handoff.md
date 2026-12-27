# Handoff 02_z3 (formale-planner-001)

## Esito
Completata. Il gate di ogni fase chiede a Z3 se il piano è eseguibile. Ammette solo una soluzione ricontrollata dal codice. In osservazione avvisa, in enforce nega.

## Criteri coperti
- F01 T18: scadenza impossibile e poi valida con Z3 vero, modalità, campi fissi.
- F07 T18: Z3 assente, alterato, lento, interrotto o con risposta non riconosciuta: nessun piano ammesso.

## Log azioni e motivi
- L'impronta di Z3 è ricontrollata prima di ogni avvio; nessun download dal gate.
- `maxReplans` conta ogni modifica del piano dichiarato dopo il primo controllo.
- Ogni piano non dimostrato lascia una riga nel registro di osservazione (`audit.cjs`), che prima nessuno scriveva; un errore di scrittura non ferma il lavoro.
- Il job `test` della CI installa Java e gli strumenti formali, perché i test usano Z3 vero.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `9eb815e89d70`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `61f2db9e6c27`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `b7886e320e74`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `513753b60c1e`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `d91c12a87019`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `0c69ea78e7ca`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `b543708c659f`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `66782021a053`: gli operandi sono oggetti, testi non vuoti o valori mancanti, quindi ?? e || danno lo stesso risultato.
- `5d67752be283`: un file mancante fa fallire comunque la lettura successiva, con lo stesso rifiuto.
- `d3f510d18298`: un file mancante fa fallire comunque la lettura successiva, con lo stesso rifiuto.

Dryer: 0 coppie toccate, 0 motivate, 134 non toccate, log be40eb6e475a
