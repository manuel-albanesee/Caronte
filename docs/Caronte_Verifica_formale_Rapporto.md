# Rapporto della verifica formale di Caronte

Chiude il piano in 21 PR. Dice che cosa è garantito, con quali prove, e che cosa resta da provare su macchine reali.

## Esito
Il gate formale stretto passa: 11 proprietà su 11, con TLA+, Z3 e Lean sulla stessa macchina. I 32 casi di collaudo del piano hanno ciascuno almeno un test citato.

Il codice è provato su Windows e Ubuntu, con Node 22 e 24, a ogni PR.

## Che cosa è garantito
| Proprietà | Che cosa promette | Come è provata |
|---|---|---|
| F01 | Una sola delega e un solo worker per generazione | Modello TLA+ e test |
| F02 | Permessi legati a sessione, generazione e policy correnti | Modello TLA+ e test |
| F03 | Risorse nell'intersezione di profilo, piano e host | Modello TLA+, Z3 e test |
| F04 | PTC in sola lettura e solo su input ancora autorizzati | Z3 e test |
| F05 | Una fase si chiude solo con prove ancora valide | Z3 e test |
| F06 | Si applica solo il candidato revisionato | Modello TLA+, Z3 e test |
| F07 | Consumi e prenotazioni entro il limite | Z3, prova Lean e test |
| F08 | Ogni richiesta ammessa arriva a un esito o a una sospensione | Modello TLA+ e test |
| F09 | Nessun diniego esistente diventa un permesso | Z3 e test |
| F10 | Continuazione autonoma solo con approvazione valida | Z3 e test |
| F11 | Il debito di qualità non sparisce senza prova | Z3 e test |

Ogni modello è controllato anche al contrario: versioni volutamente sbagliate devono essere scoperte, altrimenti il gate fallisce.

## Casi di collaudo
`node formal/gate.cjs --strict` fallisce se uno di questi test manca, è saltato o non passa.

| Caso | Proprietà | Test citati | File in `tests/` |
|---|---|---|---|
| T01 | F09 | 6 | formal-f09-t01-brief-matrix, formal-contracts |
| T02 | F02 | 3 | formal-baseline-tools, formal-config, formal-contracts |
| T03 | F01 | 3 | formal-baseline-routing, grant-concurrency |
| T04 | F01 | 2 | grant-concurrency |
| T05 | F02 | 5 | formal-baseline-routing, grant-concurrency |
| T06 | F02 | 5 | grant-concurrency |
| T07 | F08 | 16 | inflight, drain |
| T08 | F03 | 9 | isolation-boundary, isolation-candidate, isolation-sandbox, isolation-toctou, isolation-enforce |
| T09 | F03 | 6 | isolation-boundary, isolation-sandbox, isolation-enforce |
| T10 | F04 | 3 | ptc-authorize |
| T11 | F04 | 3 | ptc-authorize |
| T12 | F04 | 4 | formal-f04-t12-ptc-entrypoints, ptc-authorize |
| T13 | F05 | 37 | formal-baseline-tools, icm-stamp |
| T14 | F06 | 7 | apply-binding |
| T15 | F06 | 4 | apply-binding |
| T16 | F06 | 3 | apply-binding |
| T17 | F07 | 30 | formal-baseline-tools, budget, budget-model, budget-integration, budget-lean |
| T18 | F01, F07 | 9 | plan, planner-z3 |
| T19 | F09 | 7 | install-distribution |
| T20 | F02, F08 | 8 | inflight, drain |
| T21 | F09 | 3 | install-distribution |
| T22 | F01, F02, F03, F04, F05, F06, F07, F08, F09, F10, F11 | 11 | install-distribution |
| T23 | F11 | 2 | formal-baseline-routing, light-path-settle |
| T24 | F11 | 10 | formal-baseline-routing, light-path-settle |
| T25 | F02, F11 | 5 | light-admission |
| T26 | F11 | 4 | light-path-settle |
| T27 | F10 | 9 | formal-baseline-tools, autopilot-v2 |
| T28 | F10 | 5 | formal-baseline-tools, autopilot-v2 |
| T29 | F07, F10 | 15 | budget-integration, autopilot-v2 |
| T30 | F04 | 2 | formal-baseline-tools, ptc-authorize |
| T31 | F06 | 13 | apply-binding |
| T32 | F02, F08, F10, F11 | 12 | light-admission, autopilot-v2 |
| M07_04 | F02 | 5 | dispatch-traces, m02-dispatch |

Il replay integrato con broker host del caso M07_04 è attualmente saltato: il gate non lo considera completato.

## Problemi trovati e corretti
- R1: due worker dello stesso profilo potevano ricevere entrambi il permesso di scrivere.
- R2: un evento arrivato in ritardo poteva legarsi a una delega nuova.
- R3: un debito di qualità poteva chiudersi con un testo al posto di una prova vera.
- R4: la PTC poteva riusare un risultato dopo che il file era stato sostituito con un collegamento.
- R5: una fase restava valida dopo un cambiamento dei suoi input.
- R7: lo stop dell'autopilota poteva andare perso.
- La prova Lean ha trovato un errore nel registro del budget: la sospensione si toglieva anche con il totale oltre il limite.

## Qualità dei test
Giro completo di crapper e mutator sui 47 file di codice toccati dal piano: 5.744 mutanti, cioè piccole modifiche sbagliate che i test devono scoprire.

- Righe scritte durante il piano: ogni mutante rimasto è stato ucciso da un test oppure non cambia il comportamento. I motivi sono in `.icm/formale-finale/01_mutanti/output/formale-finale-001/handoff.md`.
- Il giro ha trovato casi senza test nel comando `icm.cjs` e nel log dei test isolati: ora ci sono.
- Codice precedente al piano: restano al massimo 660 mutanti non scoperti. È un limite superiore, perché ogni file è misurato con i suoi test e non con tutta la suite.

| File | Mutanti rimasti su codice precedente |
|---|---|
| `delivery.cjs` | 131 |
| `telemetry.cjs` | 118 |
| `ptc-local.cjs` | 116 |
| `policy.cjs` | 73 |
| `install.cjs` | 58 |
| `isolated-delivery.cjs` | 56 |
| `auto-update.cjs` | 45 |
| `caronte.cjs` | 26 |
| `validate-agent-brief.cjs` | 19 |
| `icm.cjs` | 15 |
| Altri tre file | 3 |

Le funzioni scritte dal piano restano sotto la soglia di complessità CRAP di 10. Funzioni più vecchie la superano: le più pesanti sono `configureAutoUpdate()`, `start()` e `install()`. Sono preesistenti e il piano non le ha riscritte.

## Tempi misurati
Misure su una macchina Linux con quattro processori.

| Che cosa | Tempo |
|---|---|
| Gate formale stretto completo | circa 2 minuti e mezzo |
| Controllo di una scrittura, politica spenta | mediana 15,0 ms, 99 volte su 100 entro 21,1 ms |
| Controllo di una scrittura, politica in blocco | mediana 15,5 ms, 99 volte su 100 entro 19,9 ms |

Il blocco non aggiunge un ritardo misurabile a ogni scrittura.

## Che cosa non è provato qui
| Voce | Che cosa manca |
|---|---|
| Hook in una sessione reale di Claude Code | Da provare su un progetto pilota: la CI usa eventi registrati e simulati |
| Isolamento con Sandlock | Linux con kernel 6.12 o successivo; in CI il backend è simulato |
| Isolamento con MXC | Windows 11 con MXC; l'esecuzione dei test non è ancora disponibile |
| Budget reale | Il registro limita ciò che Caronte vede; il limite del fornitore non è verificabile da qui |

Questi punti sono «non qualificati»: nessuna prova di questo rapporto li copre.

## Limiti delle prove
- I modelli TLA+ sono controllati su configurazioni piccole. Sopra quelle dimensioni valgono i test.
- La corrispondenza tra modelli e codice passa dai test, non da una dimostrazione. Per il budget il codice è confrontato con il modello Lean su passi registrati.
- Le garanzie valgono per gli strumenti che passano dagli hook. Un programma che scrive sul disco da solo si ferma soltanto con l'isolamento reale.
