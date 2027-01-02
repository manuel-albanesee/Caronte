# M07.04 — preparazione e limiti

Base `21d5c28`; M07.04 non è chiusa. Il job Lean di M07.03 è riuscito su un commit CI specifico: vedere `../m07-03/README.md`. Nessuna prova del broker host o del sistema integrato è implicata.

## M07.04.01

La traccia preesistente cattura `readGrant` dopo operazioni effettive di stato; le generazioni ricevono pseudonimi stabili e distinti per singolo test. La revisione del grant è distinta dalla revisione della soluzione. La normalizzazione non copre ancora tutte le operazioni del runtime.

## M07.04.02

`tests/helpers/schedule-trace.cjs` implementa una proiezione manuale delle azioni di `ScheduleLifecycle.tla` sul dominio finito passato dal test. Ogni prefisso della traccia di esempio viene controllato; una revisione alterata è rifiutata all'indice 2 e un secondo begin dopo revoca all'indice 5. Due pubblicazioni reali vengono proiettate dopo aver traslato di uno la revisione runtime (0 e 1) per riservare lo zero a None nel modello (1 e 2). Il resto della sequenza di schedule è sintetico: non equivale a una traccia integrata completa né a una prova che la proiezione manuale coincida con TLC su ogni stato.

## M07.04.03

Si pubblicano realmente due soluzioni con input verificato da `makeSchedule`; `markStarted` rifiuta `FV_SCHEDULE_INVALID` per il digest precedente e lo stato conserva soluzione corrente senza avvii. Il tentativo astratto di ammissione della prima revisione dopo la seconda è rifiutato dal controllore di prefisso. Questo verifica un guard reale per il digest obsoleto, non riproduce l'intera ammissione host del controesempio TLC: il broker integrato non è disponibile. Il test esistente `gate ICM nega prima di concedere la fase quando è richiesta autorità` osserva il diniego reale in assenza di autorità senza bypass. Non è stato eseguito Z3 in questa verifica; i test usano un testimone costruito e verificato localmente, non una soluzione Z3 prodotta qui.

## M07.04.04

La proprietà F02 del registro collega modello `SCHEDULE`, mutante `SCHEDULE_MUTANT` e i test di prefisso e guard. La voce del replay integrato è esplicitamente saltata, così il gate la classifica come non eseguita; i test falliti sono classificati separatamente in `codice.falliti`. Il gate completo e TLC non sono stati rieseguiti in questa sessione; la distinzione sopra riguarda la classificazione dei test, non una nuova classificazione generale di tutti gli esiti TLC. Il replay integrato, la normalizzazione completa, il confronto di tutte le tracce reali e l'esecuzione del gate restano necessari per chiudere la microfase.

`node --test tests/dispatch-traces.test.cjs tests/m02-dispatch.test.cjs tests/formal-models.test.cjs tests/formal-coverage.test.cjs`: 35 passati, 0 falliti, 1 saltato intenzionalmente (`tests.log`).

SHA-256:

```text
7498e4a92b9e8ea99dd860108a6667621d9633f585e709444281f8c070ee5333  tests/helpers/schedule-trace.cjs
443de7fecefdfed879ff6261b73ea2fcf7db491d7c747530aef37394ca145e9e  tests/dispatch-traces.test.cjs
20f9adc895394d2946a861ba959c96ca04661a8d2122819ce47ccd520831ef05  tests/m02-dispatch.test.cjs
a6ba72cf4adcafa2e2148bd3abe72066cfd564daeb9190017daaa6ac825f903e  tests/formal-models.test.cjs
d747592f3e839b40e57d070d7b83627026ecc583f4e5c1bd670fcb35e2b6d33a  formal/properties.json
84bf25706d9724c05dab21f3fdcf33991ff6160362b0b7b2ecec41a27dcad575  formal/tla/ScheduleLifecycle.tla
ddbaac2ec7eb99452f4b63211d184553b868c1ca4166ab19aa87a023b6600353  formal/gate.cjs
fed44bb0278534b1fb446baa36cb0e680c7de2876c315b093e63bc5cf8c03f11  .claude/routing/formal/schedule.cjs

```

## Estensione locale: policy, revoca e riavvio del lettore

Sulla base `6c0f7c1`, `tests/helpers/lifecycle-trace.cjs` proietta manualmente solo `Start`, `Admit`, `PolicyChange`, `Revoke` e `Complete` di `Lifecycle.tla`; `Restart` è uno stuttering del modello. `tests/dispatch-traces.test.cjs` registra ogni stato effettivo della API locale `state`: apertura, begin con una operazione, modifica reale del file policy a JSON invalido, diniego `FV_WRITE_POLICY` con revoca, lettura dello stato da un nuovo processo Node e completamento della stessa operazione pendente. Il callback usa `loadPolicy` e `assertEffect` reali con Z3 4.13.3 risolto dal manifest; il percorso policy è un fixture temporaneo, non un host attendibile. Non viene creato un grant certificato né simulato il broker.

Ogni prefisso viene controllato insieme a fase, pseudonimo di generazione e owner e presenza di un'operazione pendente. Una fase alterata fallisce al primo indice 3; una nuova ammissione dopo revoca fallisce all'indice 6. Il nuovo processo rilegge il grant persistente; la conclusione è poi invocata dal processo del test. Non è una prova di riavvio del broker o di recovery dopo crash, né una verifica esaustiva che il controllore manuale equivalga a TLC. La mappa F02/M07_04 include il test; lo skip del replay broker rimane, quindi la proprietà non è certificata.

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/dispatch-traces.test.cjs tests/m02-dispatch.test.cjs tests/formal-models.test.cjs tests/formal-coverage.test.cjs tests/formal-revocation.test.cjs tests/formal-real-solver-recovery.test.cjs
```

39 passati, 0 falliti, 1 saltato (replay broker integrato), `policy-trace-tests.log`. I test di recovery eseguono Z3 reale. Il gate formale completo non è stato eseguito. TLC 2.19 è stato rieseguito sulle configurazioni **ScheduleLifecycle**, non sulla nuova proiezione manuale: modello corretto uscita 0, 79 generati / 41 distinti / 0 in coda; mutante uscita 12, violazione `SafeRevision`, 16 generati / 10 distinti / 5 in coda (`schedule-recheck.log`, `mutant-recheck.log`). I comandi sono quelli indicati in `../m07-01/README.md`, con metadirectory temporanee nuove. L'ammissione host del controesempio e il confronto integrato rimangono aperti.

Le impronte precedenti si riferiscono alla prova originaria. Input modificati e strumenti per la nuova prova:

```text
0cdca92d8057ccb27bcda6fe530195e3806497b0f8fd6eff46eef573970f9d75  tests/helpers/lifecycle-trace.cjs
bc3f43ae13edb0f12e0b84bfbaf71a918c4c863c3b534987c4d34b92c40decb0  tests/dispatch-traces.test.cjs
b4a054178a612966e00cc0117978cd3dde21e2ed793eb3b64010cb95df67a0d5  formal/properties.json
936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88  tla2tools.jar
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  z3-4.13.3/bin/z3
```
