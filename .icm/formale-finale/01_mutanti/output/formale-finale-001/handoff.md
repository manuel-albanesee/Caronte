# Handoff 01_mutanti (formale-finale-001)

## Esito
Giro completo di crapper e mutator sui 47 file di codice toccati dal piano: 5.744 mutanti. Ogni mutante rimasto su una riga del piano è ucciso da un test oppure motivato qui sotto.

## Test aggiunti o corretti
- `tests/icm-cli.test.cjs` (nuovo): il comando `icm.cjs` lanciato come processo. Uccide i mutanti alle righe 245, 246 e 249: uso sbagliato, cartella del progetto, codice di uscita.
- `tests/delivery-check.test.cjs`: lo standard error di un test nella copia isolata deve arrivare nel log. Uccide il mutante alla riga 657 di `delivery.cjs`.
- `tests/ptc-handles.test.cjs` e `tests/ptc-run-desc.test.cjs`: un mutante in `handles.cjs` e uno in `ptc-mcp-server.cjs`.
- `tests/grant-concurrency.test.cjs`: in «50 giri a due processi» chi riceve `FV_BUSY` riprova e deve arrivare a `FV_CONFLICT`. Asserzioni invariate. Il fallimento visto una volta su Windows si riproduce accorciando l'attesa del lock.

## Mutanti rimasti, equivalenti
- `windowsHide`: si vede solo su Windows (attempts 33, autopilot 204, state 232 e 493, z3 20, supervise 49 e 73, rollback 42, delivery 656, reuse-search 199).
- `??` su valori mai vuoti ma falsi: state 186, 192, 208, 337, 371, 388, 425, 453, 464; planner 19, 30, 128, 129, 160, 186; plan 60, 71, 80, 90, 156; doctor 18; icm 203; isolated-delivery 930; install 352.
- Un millisecondo o una lunghezza esatta sul limite: state 124, 193, 436; supervise 22. Durata delle attese: state 31, 32.
- Stesso esito per altra via: state 87 e 264; planner 62; supervise 87 e 91; policy 411 e 415; validate-agent-brief 243; delivery 511, 518, 553, 655; js-symbols 103 e 118; decision-search 348; reuse-search 479.
- Altri `??` e `?.` su valori mai vuoti ma falsi: icm-task 34, record-telemetry 12, budget-usage 29, formal-cli 19, update-cli 23, otto in `budget.cjs`. Limiti esatti: `budget.cjs` 203 (età del file), telemetry 186. `budget.cjs` 111: il conteggio dei doppioni è riscritto alla chiusura del record; 184 `windowsHide`; 203 `force` su un file che esiste.
- `lean/check.cjs` 9: `windowsHide` e un tetto di memoria per l'output. `judge.cjs` 13: la riga intera comincia con lo stesso numero. `gate.cjs` 80: `windowsHide`.
- reuse-search 215: due voci della stessa cartella non hanno mai lo stesso nome e l'ordinamento guarda solo il segno; 536: un punteggio non può valere esattamente una soglia fatta con il logaritmo.

## Mutanti sopravvissuti con le suite ridotte e uccisi con la suite giusta
- state 104 (grant-state), contracts (inflight, drain), z3 19 e 21 (planner-z3), policy 176, 177, 180 e validate-agent-brief 211-227 (isolation-notice), policy 332 e light-path 405 (light-admission), light-path 427 (light-path), install 29, 81, 84 (kit-static-analysis), delivery 567 e 580 (drain) e 662 (delivery-check, rifatto a mano).

## Log azioni e motivi
- Il giro usa i soli test del file, non tutta la suite: un sopravvissuto è stato riprovato con gli altri test che lo toccano prima di giudicarlo.
- Per `light-path.cjs` e `delivery.cjs` ogni mutante esegue solo i test che, secondo la copertura, passano dalla funzione cambiata: stesso giudizio, meno tempo.
- Nove file risultavano finiti ma la copia di lavoro non partiva: rimisurati.
- I test di aggiornamento e installazione hanno bisogno di un clone completo: `auto-update.cjs`, `caronte.cjs` e `install.cjs` sono misurati lì.
- Codice precedente al piano: contato e dichiarato nel rapporto, non corretto qui.
- Lint, due segnalazioni vecchie lasciate perché fuori dallo scopo: 5b25390b130b90a2 (`os` non usato in grant-concurrency) e 7009e27eec1c81d9 (assegnazione annidata in ptc-handles).
- Prima CI: il test sullo standard error falliva su Windows, perché il finto isolamento dei test non legge i moduli ESM. Il finto runner ora è CommonJS, asserzioni invariate; il mutante resta ucciso.

Dryer: non applicato (nessun codice di produzione nel diff).
