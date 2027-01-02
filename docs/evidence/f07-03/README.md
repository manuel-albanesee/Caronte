# F07.03 — pilota isolato, nessuna promozione

Base `8fc3c15`. F07.01/F07.02 e baseline provider reali sono pendenti: non si chiude la fase. Nessuna modifica o scrittura del catalogo attivo.

## F07.03.01

La candidata `interval-candidate-v1` descrive un riuso della strategia locale esistente `interval-v1`, già esercitata dal test `reservation and interval boundaries and invalid domains` in `tests/f0301-catalog.test.cjs`. Ipotesi esplicite: interi sicuri JavaScript e limiti ordinati; la logica è inclusiva ai due estremi. La candidata è una descrizione sperimentale, non una nuova voce valida di `StrategyV1` né un'approvazione.

## F07.03.02

Z3 4.13.3 reale, binario con hash sotto indicato: la query confronta due formulazioni matematiche equivalenti dell'intervallo su tutti gli interi ordinati (UNSAT), e il mutante con limite inferiore stretto ha un controesempio sul bordo (SAT). Questo confronto non prova l'equivalenza del codice JS con il modello SMT. La fixture usa inoltre valori di bordo e un valore massimo sicuro nel codice locale, e controlla che limiti invertiti e versione 2 vengano rifiutati. Non è verifica esaustiva di tutte le versioni o dell'intero dominio runtime. Un mutante fallito non costituisce un controesempio alla strategia corretta.

## F07.03.03

`publication` nega sempre `FV_STRATEGY_HOST_APPROVAL_UNAVAILABLE` anche se il chiamante fornisce un'approvazione; non legge o scrive il catalogo. Manca un registro di approvazione host con provenienza, protezione, binding al contenuto e verifica prima della pubblicazione. Non esiste approvazione reale in questa prova.

## F07.03.04

La fixture richiama la strategia locale senza provider e simula una revoca in memoria; il grafo dimostrativo marca obsoleti strategia, task e prova discendenti, e blocca il riuso successivo. `withdraw` è una chiamata di test esplicita, non verifica un controesempio né cambia il catalogo, e il grafo viene fornito dalla fixture. Non è dimostrata revoca persistente, automatica o integrata: occorrono un controesempio verificato, grafo affidabile e revoca host atomica. Il requisito di riuso e revoca integrati resta aperto.

La prova originale (`tests.log`) usava `F0703_Z3`; nella CI PR91 job Ubuntu22 `164579301084` il test 1050 è stato saltato perché tale variabile non era configurata. Il test usa ora `locateZ3` e `runZ3` standard: il resolver controlla l'impronta del binario contro il manifest installato. Con HOME dedicata contenente `.caronte/formal-tools` collegata al kit e senza `F0703_Z3` né `CARONTE_FORMAL_TOOLS`:

```sh
env -u F0703_Z3 -u CARONTE_FORMAL_TOOLS HOME=/tmp/f0703-dedicated-home PATH=/workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin:$PATH node --test tests/f0703-promotion.test.cjs
```

2 passati, 0 falliti, 0 saltati (`resolver-tests.log`). Con HOME temporanea vuota e le stesse variabili rimosse: 1 passato, 1 fallito, 0 saltati, `FV_Z3_MISSING` (`missing-tests.log`); assenza o alterazione non certifica la prova. La CI corretta non è ancora stata rieseguita. La verifica locale non sostituisce le prove integrate o provider reali.

SHA-256:

```text
6632121b902bed904ebc253057865cf3b9aed2d2d36fde9105b23f440253278f  formal/experiments/strategy/pilot.cjs
55086d40ee71fa7f00dee49a9b5d5f398d11aa74c3267e1999b6522dcee48a6d  tests/f0703-promotion.test.cjs
4612b2763ecfa74e7762a1b05263372cedf314de760a1e0e7f734e6b53a27f49  .claude/routing/factory/catalog.cjs
872a3b51f291047c5e951053b6f3549b953e39c7de30e27c48c3272717b241d2  .claude/routing/factory/invalidate.cjs
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  /workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin/z3

```
