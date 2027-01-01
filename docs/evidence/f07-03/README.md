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

Comando: `F0703_Z3=/workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin/z3 node --test tests/f0703-promotion.test.cjs`. Due test passati, nessuno saltato (`tests.log`). Il test controlla l'hash del binario prima dell'esecuzione; se la variabile manca il test Z3 è saltato, non considerato riuscito.

SHA-256:

```text
6632121b902bed904ebc253057865cf3b9aed2d2d36fde9105b23f440253278f  formal/experiments/strategy/pilot.cjs
2c1a7eff7eba72f59604d741c559aece35a9e4232b3571e0222a33c061e72e8f  tests/f0703-promotion.test.cjs
4612b2763ecfa74e7762a1b05263372cedf314de760a1e0e7f734e6b53a27f49  .claude/routing/factory/catalog.cjs
872a3b51f291047c5e951053b6f3549b953e39c7de30e27c48c3272717b241d2  .claude/routing/factory/invalidate.cjs
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  /workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin/z3

```
