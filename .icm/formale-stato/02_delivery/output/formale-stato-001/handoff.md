# Handoff 02_delivery (formale-stato-001)

## Esito
Completata. `delivery.cjs` usa `state.cjs` per aprire, assegnare e chiudere una delega. R1 e R2 sono corretti: due worker non ricevono più lo stesso permesso e un evento tardivo della delega precedente resta negato.

## Criteri coperti
- F01 T03: arresto tra intenzione e scrittura, poi un solo permesso; 50 giri con due processi.
- F01 T04: due piani nello stesso worktree danno una sola delega; worktree distinti sono indipendenti.
- F02 T05: stesso agent, sessione diversa o comando già visto: negato.

## Log azioni e motivi
- Le precondizioni di `authorize` stanno in `requireOrchestrator`: stesse regole, funzione più semplice.
- `tests/delivery-guards.test.cjs` raccoglie i rifiuti prima senza test: autorizzazione, scarto, revisione isolata.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator e duplicazioni
- `948a870363b7`: equivalente. Il piano rifiuta già i file di controllo quando viene creato, quindi qui il terzo argomento non cambia il risultato.
- `37fe063d1747`: `tests/formal-baseline-routing.test.cjs` 24-27 e `tests/grant-concurrency.test.cjs` 101-104. Motivata: aiuto di poche righe, suite indipendenti.
- `4538d1019e73`: `tests/formal-baseline-routing.test.cjs` 38-41 e `tests/grant-concurrency.test.cjs` 118 e seguenti. Motivata: stesso motivo.

Dryer: 2 coppie toccate, 2 motivate, 113 non toccate, log a42b4b49e741
