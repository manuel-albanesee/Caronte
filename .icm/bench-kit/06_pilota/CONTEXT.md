# 06_pilota — calibrazione del revisore e pilota a pagamento

ROUTING: meccanica · profilo implementazione-haiku (lotti ripristinabili). Il coordinatore rilancia i lotti; i calcoli li fanno solo gli script.

## Obiettivo
Entro il tetto approvato per il pilota:
- calibrare il revisore cieco;
- eseguire il warm-up e le sessioni del pilota (2 lavori × A/B/C);
- misurare il costo reale e proiettare quello della misura completa;
- decidere `procedi` oppure `sospendi`.

## Input
- protocol.json di 01, `budget.json` di 05
- `tools/caronte-bench/bench.cjs`, `tasks.cjs`, `review.cjs`, `calibration.json`

## Procedura
1. Con `CARONTE_BENCH_LIVE=1`, esegui un lotto con `node tools/caronte-bench/bench.cjs run --pilot --max-sessions 2 --state .icm/bench-kit/06_pilota/output/bench-kit-001/state --budget .icm/bench-kit/05_approvazione/output/bench-kit-001/budget.json --out .icm/bench-kit/06_pilota/output/bench-kit-001/pilot.json`.
2. Ripeti un lotto per delega finché il runner non segnala il completamento, perché Haiku ha maxTurns 8. Il runner esegue prima la calibrazione (calibrationFirst) e si ferma da solo se `budgetAllows` è falso.
3. Calibrazione: Sonnet; se non passa, Opus (escalation). Se fallisce anche Opus, la fase si ferma con BLOCCATO.
4. Il worker non modifica codice, protocollo o lavori: segnala gli errori nell'handoff.

## Output
- `.icm/bench-kit/06_pilota/output/bench-kit-001/pilot.json`
- `.icm/bench-kit/06_pilota/output/bench-kit-001/handoff.md` (lotti eseguiti, sessioni fallite e scartate con il motivo)

La directory `state/` è di lavoro e non fa parte degli output.

## Formato di pilot.json (controllato dal verify)
- `frozen: {protocolSha256, tasksDigest}`, uguali all'hash di protocol.json e a `tasks.freezeDigest()`.
- `budgetSha256`: hash di budget.json.
- `preflight: {ok:true, checks:{ecc, rtk, fsr, ubTools, auth, configIsolation, kitPathHidden, oracleHidden, armAVanilla}}`, tutti a true. `armAVanilla` certifica che progetto, config e ambiente della sessione A non contengono nulla del metodo Caronte (regole di `setupArm('A')` e `sessionEnvFor('A')` del contratto 04).
- `calibration: {passed:true, model:"sonnet"|"opus", correct, agreement, costUsd}` sopra le soglie del protocollo.
- `sessions`: righe `{id, arm, task, rep, warmup, status:"ok"|"failed"|"discarded", costUsd>=0, initOk, oracleTouched, ...}`.
  - Esattamente 1 warm-up e ogni coppia lavoro × braccio del pilota presente.
  - `initOk:false` oppure `oracleTouched:true` impongono `status:"discarded"`.
- `totalCostUsd`: somma dei costi delle sessioni più `calibration.costUsd`, non oltre `budget.capsUsd.pilot`.
- `projection: {totalUsd, cuts}`; `cuts` è un prefisso di `protocol.budget.cuts`.
- `decision`:
  - `procedi` solo se `projection.totalUsd` non supera `budget.capsUsd.total` e i tagli non includono `sospendi-e-chiedi`;
  - altrimenti `sospendi`: serve una nuova approvazione e 07 non parte.

## Verify
- `bench.cjs check --pilot --in pilot.json --protocol ... --budget ...`.
- Asserzioni sul formato sopra, sui tetti e sui digest congelati.

## Qualità
Nessun codice scritto: tool di qualità non applicabili.

## Arresto
pilot.json completo e verify verde, oppure decisione `sospendi` riportata al coordinatore. Il verify accetta `sospendi`; è il verify di 07 che fallisce.
