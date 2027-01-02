# M07.01 — ricevute di preparazione del modello

Base: `e2616ed144dbe4be7bec2bb80cea49ae140cc26a` (ramo locale). F04.03.04 non è disponibile in questa base: il piano consente la preparazione M dopo M04, ma ingresso e criterio di uscita integrato restano **pendenti**. Non è una prova del runtime né una certificazione di F04 o della fase intera.

## M07.01.01 — mappa e astrazioni (preparata)

Il modello preesistente `Lifecycle.tla` usa `s.gen`, `s.owner`, `s.phase`, `s.pending` e `s.badPhase` per generazione, proprietà, chiusura e operazioni. `ScheduleLifecycle.tla`, già presente come prototipo separato, è esteso qui: `revision`/`chosenProfile` rappresentano soluzione e profilo, `owner` il singolo grant e la prenotazione logica della risorsa condivisa, `grantRevision`/`grantProfile` la decisione associata, `pending` un'operazione in volo, `revoked` la chiusura, `started` il congelamento dopo avvio. Il valore 0 significa assenza. La revisione della soluzione non è la revisione interna del grant in `state.cjs`.

Riferimenti della base: `formal/schedule.cjs` pubblica con lock separato e `markStarted` congela l'avvio; `state.cjs` gestisce `authorize`, `begin`, `revoke`, `complete`, `reconcile` e `release`; `delivery.cjs` collega autorizzazione e verifica. Le prenotazioni contabili di budget non sono modellate. Un proprietario scalare impone a priori una sola occupazione: unicità ed esclusione controllano questo dominio astratto, non dimostrano l'implementazione concorrente.

## M07.01.02 — transizioni (preparate)

`Publish` pubblica le revisioni 1 e 2 in ordine prima dell'avvio; `Admit` combina controllo e acquisizione della risorsa; `Begin` registra un'operazione; `Revoke` impedisce nuovi inizi; `Stop` rappresenta il completamento, `Reconcile` la cessazione accertata, e `Release` libera solo dopo revoca e fine delle operazioni. Come nel runtime, riconciliare non rilascia di per sé il grant. Il modello usa una sola operazione booleana e una sola risorsa condivisa; astrae identità worker/sessione, digest, validazione, crash, lock distinti, più operazioni e risorse, e l'effettivo collegamento atomico tra schedule e stato. In particolare l'atomicità di `Admit` e congelamento è un'ipotesi del modello, non una proprietà verificata del codice. Il modello limita a un avvio per esecuzione e non prova fairness o progresso. La riconciliazione presuppone che la cessazione sia stata accertata; non la dimostra.

## M07.01.03 — invarianti (preparati)

`UniqueGrant`, `ResourceExclusion`, `ProfileConsistency`, `SafeRevision`, `NoAfterRevocation`, `PendingHasGrant` e `TypeOK` sono controllati. `badBegin` registra tentativi *ammessi* dopo revoca, non tentativi rifiutati; il controllo è incorporato in `Begin`. La singola variabile `owner` rende strutturali unicità ed esclusione, quindi questi controlli non cercano corse nell'implementazione. La mappatura e il confronto di tracce runtime restano lavoro M07.04.

## M07.01.04 — TLC (ricerca finita eseguita; integrazione pendente)

Da `formal/tla`, usando il JAR indicato e una directory temporanea vuota diversa per ogni esecuzione:

```sh
java -XX:+UseParallelGC -cp /workspace/scratch/c50807a71934/tla2tools.jar tlc2.TLC -workers 1 -config SCHEDULE.cfg -metadir /tmp/m07-tlc-good5 ScheduleLifecycle.tla
java -XX:+UseParallelGC -cp /workspace/scratch/c50807a71934/tla2tools.jar tlc2.TLC -workers 1 -config SCHEDULE_MUTANT.cfg -metadir /tmp/m07-tlc-bad5 ScheduleLifecycle.tla
```

TLC 2.19, JAR SHA-256 `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`. Entrambe le configurazioni hanno due richieste, due revisioni, due profili e una risorsa implicita. Variante corretta: uscita attesa/osservata 0, 79 stati generati, 41 distinti, 0 in coda, profondità 6. Mutante: uscita attesa/osservata 12, `SafeRevision` violato, 16 stati generati, 10 distinti, 5 in coda, profondità 4; si interrompe al primo controesempio e non esaurisce lo spazio. Traccia: pubblicazioni 1 e 2, poi ammissione della richiesta 1 con revisione 1. Log completi locali: `schedule.log`, `mutant.log`. Nessuno skip TLC. Questa ricerca finita è soggetta alle astrazioni e al fingerprinting di TLC.

Registro casi e riferimento F02 aggiornati per eseguire i due casi nel gate esistente; ciò non equivale al confronto con il runtime richiesto in M07.04. Test: `node --test tests/formal-models.test.cjs tests/formal-coverage.test.cjs`; 26 passati, 0 falliti, 0 saltati (`tests.log`). Nessun gate completo eseguito.

SHA-256 degli input e dei file di integrazione:

```text
84bf25706d9724c05dab21f3fdcf33991ff6160362b0b7b2ecec41a27dcad575  formal/tla/ScheduleLifecycle.tla
a9258f507b59a6bb51f56c886e7917a9c5130c223edec761176ba29552094635  formal/tla/SCHEDULE.cfg
8416d8b921f957e7225fe8d6817cafd32afe8e18c529a626c508705a46abaf36  formal/tla/SCHEDULE_MUTANT.cfg
062dc94380b2b018e92151bec10587ff936158f28bb9207aa53af6143eea8990  formal/tla/cases.json
a83b48dfef2d474ed61fdfeff919dada279e7ef0f8bce825a539ccc83d6702cf  formal/properties.json
05b0ebfaa888eef4e6aeba075c5252bb333948796cf5a880f294ee70671279b0  tests/formal-models.test.cjs
```
