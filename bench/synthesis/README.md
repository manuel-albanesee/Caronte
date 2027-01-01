# F07.02 — metriche preparatorie

Base `be83fd5`; F07.01.04 non è disponibile in questa base. Questi strumenti e fixture non completano la microfase né valutano strategie di generazione. Nessuna baseline LLM/provider o prova di qualità comparabile è stata osservata; non si afferma alcuna riduzione.

## F07.02.01

`summarizeResources` somma `totalCost` su tutte le esecuzioni, inclusi rifiuti, timeout e altre classi, e divide per il numero classificato `accepted`. Zero accettazioni, costi mancanti o insieme vuoto producono `null` (non definito). Il costo totale è fornito dalle osservazioni: non si presume che CPU, token e costo provider siano già convertiti nella stessa valuta. Tutti i costi vanno raccolti con unità e tariffa comuni prima del confronto.

## F07.02.02

Input, output, cache read, cache write, CPU in millisecondi, costo provider e costo totale sono distinti; un valore `null` in una categoria rende non definito il totale di quella categoria. p50/p95 di latenza sono calcolati separatamente per cold e warm con percentile nearest-rank, riportando numero di esecuzioni e numero di misurazioni; un campione piccolo non giustifica conclusioni stabili.

`local-observed.json` registra una sola esecuzione del validatore sintetico locale: dieci ripetizioni dello stesso input, una etichettata cold e nove warm, con tempi wall clock. L'etichetta cold significa solo prima chiamata nel processo, non cache o macchina fredda controllata; il campo outcome indica il rifiuto atteso degli input malformati, non una soluzione accettata da utenti. Il costo è `null`, non zero. Token, CPU e costi provider non sono raccolti. Non è baseline di un modello, né un esperimento accoppiato; non generalizzare questi tempi.

## F07.02.03

`bootstrapByFamily` richiede coppie già appaiate con family e caseId distinti, riporta n, seed, iterazioni, differenza media destra meno sinistra e intervallo percentile bootstrap al 95%. Campiona le coppie all'interno di ciascuna famiglia; non valida da sé che le coppie rappresentino task, budget o qualità comparabili. I test usano seed 42 e 100 ricampionamenti sintetici. Nessun intervallo reale di confronto provider è stato calcolato.

## F07.02.04

I contatori `false-positive`, `false-rejection`, `equivalent-mutant` e `inconclusive` sono distinti da accepted, rejected e timeout. Sono etichette reciprocamente esclusive inserite dall'osservatore; non sono classificazioni indipendenti verificate né stimano prevalenza senza un protocollo di etichettatura. Zero falsi positivi osservati non implica probabilità nulla. Il runner locale non misura queste classi; i suoi zeri non costituiscono una valutazione della qualità.

Test `node --test tests/synthesis-benchmark.test.cjs`: 4 passati, 0 falliti, 0 saltati (`tests.log`). Dati sintetici per esercitare i calcoli, non risultati di benchmark; servono corpus F07.01, run reali, baseline appaiate, unità di costo definite e valutazione comparabile prima di qualunque affermazione.

SHA-256:

```text
1b649e2ebd4813ec53393f59f41e8d6cf27afd9d5faee6541d23ed8c56541697  tools/caronte-bench/synthesis/metrics.cjs
c36f683743affa171862cf7fca48069d537f6fde38ac09f6ab06262ad118d745  tools/caronte-bench/synthesis/local-run.cjs
4bcc0c6570c9502dda7e96de4776f21f9af0abc03e5fbeeee1ff16ec27418f83  tests/synthesis-benchmark.test.cjs
123f665965794bab2567ba6a18c54b0c4bbc85ef46aa9f6a45f759c488f4b341  bench/synthesis/local-observed.json

```
