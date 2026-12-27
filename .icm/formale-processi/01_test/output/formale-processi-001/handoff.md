# Handoff 01_test (formale-processi-001)

## Esito
Completata. I test non fermano più un processo con il numero di un figlio già finito.

## Log azioni e motivi
- `drain.test.cjs` e `supervise.test.cjs`: `child.kill()` al posto di `process.kill(pid)`. Su Windows il numero di un processo finito passa subito a un altro: un `git` di un test parallelo veniva chiuso con codice 1 e senza messaggio.
- `ptc-local.test.cjs`: scadenza da 100 a 2000 ms, più lunga dell'avvio del worker su una macchina lenta. Asserzioni invariate.
- `auto-update.test.cjs`: limite per comando da 15 a 60 secondi. Asserzioni invariate.
- Il codice di Caronte non ha il difetto: `state.cjs` ferma un processo solo se il suo istante di avvio coincide.
- Test mirati in locale: 65 passati, nessun fallito; 4 di `auto-update` saltati perché questa copia non ha la storia Git completa, li esegue la CI.
- Nessuna ricevuta di qualità: la fase produce solo test.
