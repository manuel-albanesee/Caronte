# Handoff 01_test: test-stato-occupato-001

## Log delle azioni (Keep a Log)
- Aggiunte al test «F10 T32: stato occupato...» le asserzioni nuove (stopMs >= 250, promptMs >= 1000, cliMs >= 1000, promptMs > stopMs) con l'orologio reale: osservato verde (1 test, 0 falliti) in quel momento.
- Aggiunto l'helper `virtualClock` vicino a `cliStop` e riscritto il corpo del test con `clock.timed` e `try/finally` più `t.after`. Motivo: la durata misurata comprende solo l'attesa voluta da `acquire`, non i processi Git lenti. Titolo e asserzioni originali invariati (limite `< 900` con «Stop attende poco» compreso).
- Nessun codice di produzione modificato.

## Esiti osservati
- `node --test tests/autopilot-v2.test.cjs`: 24 test, 24 pass, 0 fail, 0 skipped, 0 todo.
- Con preload temporaneo (cattura `Atomics.wait` prima dell'helper, 250 ms reali per ogni `spawnSync`): il solo test è passato, 1 pass 0 fail. Il primo tentativo del preload non catturava `Atomics.wait` e il test falliva; corretto il preload, non il test.
- 5 esecuzioni consecutive del solo test: nessun fallimento.
- `delivery.cjs check` ha risposto «Nessun test mirato autorizzato per questo piano»; eseguito il comando di ripiego sopra.

## Verificati dal verify della fase
20 ripetizioni, preload e mutanti (STOP_WAIT_MS = 1000, COMMAND_WAIT_MS = 250, scadenza ignorata, scadenza già passata): verificati dal verify della fase.

## Dryer e qualità
Dryer: non misurato; modifica limitata a un file di test, esente da crapper e mutator come da CONTEXT.md.
