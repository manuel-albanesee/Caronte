# Feature: nuova capacità

Esito: criteri di accettazione coperti. Worker: implementazione-sonnet o ecc-tdd-guide (ROUTING: sviluppo).

## Quando non usarla

- Il comportamento esiste ma è sbagliato: usa bug-fix.md.
- Il comportamento esterno non cambia: usa refactoring.md.
- La richiesta ha fasi dipendenti o una scelta di architettura aperta: prima sviluppo-icm o /decisione, poi questa procedura dentro ogni fase.

## Passi

### P1 Criteri

- Input: richiesta, fatti della conversazione e codice esistente letto in modo mirato; prima di prevedere funzioni nuove in JavaScript, `node tools/ptc-local/reuse-search.cjs "<obiettivo>"` elenca fino a 5 funzioni esistenti con file, uso e test (suggerimento, non vincolo; uscita 1 = nessun candidato); il risultato porta alla scelta `RIUSO:` che ogni delega di scrittura dichiara in INPUT.
- Uscita: da uno a cinque criteri osservabili nel piano di consegna, ciascuno con il suo test mirato.
- Verifica: ogni criterio nomina un test e un esito controllabile; nessun criterio generico come «funziona».
- Nel piano lega il criterio al test con `tests` ed `expect:"red-green"`; se non è testabile usa `untestable` con il motivo (CONSEGNA.md, «Criteri legati ai test»).

### P2 Test per criterio

- Input: criteri di P1.
- Uscita: un test mirato per criterio, con il criterio richiamato nel titolo del test.
- Verifica: prima dell'implementazione i nuovi test falliscono per l'assenza della capacità.

### P3 Implementa il minimo

- Input: test di P2 e file di codice del piano.
- Uscita: diff che fa passare i test, senza capacità non richieste.
- Verifica: test mirati verdi con ricevuta fresca e handoff per criterio registrato (CONSEGNA.md, «Dopo la consegna»).

### P4 Qualità

- Input: diff della consegna, file di codice e test mirati del piano.
- Uscita: ricevuta di qualità e handoff con riga Dryer e log, come da ub-mode.
- Verifica: suite completa eseguita dall'orchestratore e ricevuta di qualità valida per il piano o per la fase.

## Quando fermarsi

- I criteri non si possono rendere osservabili: chiedi all'utente e non avviare il worker.
- Servono file o moduli non previsti dal piano: torna a P1 con un nuovo piano.
- Il requisito non entra nel disegno attuale: «Redesign From First Principles» di ub-mode, con /decisione.
- Ricevuta di test o di qualità mancante o obsoleta: il lavoro resta aperto.
