# Handoff 01_runner (ptc-bench-v3-live-001)

Stato: file scritti. Il check del piano non e autorizzabile in questa sessione; i test mirati sono stati eseguiti dall'orchestratore. Unico rosso (test scarti, modo crash: lo stub non emette result, costUsd 0, il budget non ferma, 24 righe corrette) risolto correggendo il test; il modulo non e cambiato.

## Keep a Log
- Letti contratto CONTEXT.md, ptc-bench.cjs, scenarios-v3.cjs, metrics-v3.cjs: le API coincidono col contratto.
- Scritto tools/ptc-bench/live-v3.cjs (modulo e CLI `run` / `check-results`).
- Scritto tests/ptc-bench-v3-live.test.cjs (17 test, stub `claude` come script node in directory temporanea, install iniettato).
- Ordine TDD non rispettato: il modulo e stato scritto prima dei test; il rosso non e stato osservato.
- `node .claude/routing/delivery.cjs check 191a6c67-7184-422e-a983-3293c1383602` ha risposto: "Nessun test mirato autorizzato per questo piano." (grant attivo assente o con id/agent diverso, oppure piano senza test registrati). I test sono stati eseguiti dall'orchestratore.

## Esportazioni
planLive, promptFor, claudeArgs, parseLiveStream, classifyPtc, checkInit, scoreAnswer, sessionEnv, checkResults, summaryLines, runLive(argv, over). CLI: `node tools/ptc-bench/live-v3.cjs run --out <results.json> --budget-usd <N> [--seed S] [--resume]` con PTC_BENCH_V3_LIVE=1; `check-results --in <results.json>`.

## Forma di results.json
`{meta:{runId,live,stub,model,seed,planned,budgetUsd,spentUsd,stoppedForBudget,startedAt,claudeVersion}, rows:[...campi del contratto]}`; scritto in modo atomico dopo ogni riga, con `tabella.md` accanto.

## Comando per la fase 02
`PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --out <results.json> --budget-usd <N>`

## Limiti noti
- Versione di claude non verificata; gli invii reali non sono stati provati.
- `runLive` accetta `over` ({env, install, tmpRoot, log, timeoutMs, now}) per i test.
- In `summaryLines` il risparmio sulle mediane modelEquivalent usa le sole righe valide.


## Aggiornamento finale
- Stato finale: 86+ test eseguiti dall'orchestratore, crapper massimo 9.1, mutator 95.9% (208/217) con equivalenti motivati. Ordine TDD non rispettato.
- Comportamento: riga con evento result ma senza JSON estraibile (o error_max_turns/error_max_budget_usd) non scartata: discard null, answer null, exact false. Restano solo guardia-init e processo.
- Refactor per CRAP: applyMessage con tabella HANDLERS, buildRow/usageFields/rowIdFields, rowReasons spezzata (costReasons, discardReasons, exactReasons), makeCtx spezzata.
- check-results: discard ammesso solo null/guardia-init/processo; con answer null exact deve essere false.
- Nuovi test: max-turns/garbage, binario inesistente, defaultInstall (successo e fallimento), parseLiveStream irregolare, sessionEnv, checkResults discard/answer.

## Test per i mutanti sopravvissuti (tests/ptc-bench-v3-live.test.cjs)

Il modulo non e stato modificato. Esito dei test e dei tool di qualita: dell'orchestratore.

Equivalente aggiuntivo: 478 `spentUsd: 0 -> 1` nello stato iniziale: executeRun riassegna subito `spentUsd = sumCost(state.rows)`, quindi il valore iniziale non e osservabile.
Test aggiunto per 474 (`stoppedForBudget` false dopo `--resume`): riprende un results completo e asserisce false.

Nuovi test e stub (modalita `rmroot`, `STUB_ANSWER`, `STUB_VERSION_MODE`):
- scoreAnswer: JSON dopo testo con code spurie, valore falsy 0 (righe 144, 152).
- parseLiveStream: righe non oggetto e contenuti con elementi nulli (64, 90).
- exact con risposta corretta e guardia-init (264); permissionDenials e numTurns per modalita (250).
- claudeVersion: codice diverso da 0, output vuoto, righe multiple (454).
- cleanup con root e cfg gia rimossi, nessun residuo (234); messaggio defaultInstall (205).
- parseArgs, seed, budget 10, spesa uguale al budget, resume/non resume con file assente o incompleto, live/stub dopo resume, spentUsd iniziale (428, 436, 444, 472, 474, 478, 488).
- checkResults: schema non valido senza eccezioni (304), etichette e costUsd limite (311, 314, 237), arresto per budget (350), tolleranza 1e-9 (352).
- summaryLines: valori nulli, mediane non ordinate pari/dispari, mediana A nulla, dati mancanti (368-392).

Mutanti equivalenti o non osservabili:
- 144 `>` -> `>=`: text[start] e il carattere di apertura, mai uguale a quello di chiusura.
- 155 `<` -> `<=`: t[length] e undefined, saltato.
- 190 `done` true -> false: resolve e idempotente, il flag evita solo lavoro ripetuto.
- 195 `code: -1` / delete: il codice di errore di spawn non e osservabile (stdout vuoto porta comunque a `sconosciuta` e `processo`).
- 287 `?? ''` -> `||`: discard e null o stringa non vuota.
- 415 `??` -> `||`: la decisione e null/undefined oppure stringa non vuota, stesso risultato.
- 188-205 altri rami legati a errore di spawn dell'install: non raggiungibili via API pubblica.
