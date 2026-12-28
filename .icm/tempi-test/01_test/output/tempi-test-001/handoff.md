# Handoff 01_test (tempi-test-001)

## Azioni e motivi (Keep a Log)
- `tests/inflight.test.cjs`, «F08 T07: costo di una registrazione»: sostituito il limite di tempo (mediana) con conteggi deterministici di fsync, rename, link, attese Atomics.wait (ms richiesti) e spawnSync; contesa FV_BUSY con `busy(dir)`. Le due righe `held`/`contested` sono state ridotte a `const contested = boundDir();`, equivalente e piu semplice (riuso di `boundDir`).
- `tests/grant-concurrency.test.cjs`, «F01 T03: 50 giri a due processi»: rimossa la durata; i figli riportano nel campo `cost` waits, minMs, maxMs, fallimenti, fsync, linkOk, busy; il padre li verifica a ogni passo. Motivo: i test non devono dipendere dalla velocita della macchina.
- Nessun file di produzione modificato: `state.cjs` identico a `dba7286`.

## Costanti di fsync (vincitore)
- authorize 4, bind 4. Misurate dal worker precedente sul working tree (codice di `dba7286`) con un contatore temporaneo nei figli; sono scritte come letterali nel test con commento di origine.

## Segnale di non compattazione
- A ogni giro `journal.jsonl` deve crescere (size > lastSize) e restare sotto `state.JOURNAL_LIMIT`: una compattazione ridurrebbe la dimensione e farebbe fallire l'asserzione.

## Test eseguiti
- `node --test tests/inflight.test.cjs`: 26 pass, 0 fail (Linux, Node 22).
- `node --test tests/grant-concurrency.test.cjs`: 14 pass, 0 fail (osservato dall'orchestratore).
- `delivery.cjs check`: «Nessun test mirato autorizzato» (nel container mancano gli hook), ricevuta non prodotta.
- Mutanti M1, M2, M3 e disco lento: verificati dal verify della fase.

## Dryer
Dryer: non misurato. Cambiano solo file di test, nessun codice di produzione.
