# 01_drenaggio - drenaggio, scadenze, arresto dei processi, confini (PR 9; P04; T07, T08, T09, T20)

Run `.icm/formale-drenaggio/run.json` (runId `formale-drenaggio-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (drain, superviseRun, messaggi, test F08 T07, F03 T08, F03 T09, F02 T20).

## Scopo
drain in state.cjs con fase DRAINING persistente; review e discard di delivery.cjs drenano prima del calcolo
(off/observe: rilascio con pending; enforce: attesa, arresto del gruppo, suspended se non provato);
supervise.cjs nuovo per l'esecuzione con scadenza e prova di cessazione dell'albero.

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/state.cjs`, `.claude/routing/delivery.cjs`,
  `.claude/routing/supervise.cjs`, `.claude/routing/formal/contracts.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-drenaggio/01_drenaggio --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/drain.test.cjs tests/supervise.test.cjs tests/isolation-boundary.test.cjs tests/grant-state.test.cjs tests/delivery-guards.test.cjs tests/delivery-check.test.cjs" --receipt .icm/formale-drenaggio/01_drenaggio .claude/routing/state.cjs .claude/routing/delivery.cjs .claude/routing/supervise.cjs .claude/routing/formal/contracts.cjs`.
- implementazione-sonnet: `tests/drain.test.cjs`, `tests/supervise.test.cjs`, `tests/isolation-boundary.test.cjs`,
  `tests/delivery-check.test.cjs` (check, runTest, testEnv e checkIsolated di delivery.cjs, rapido),
  `formal/properties.json` (F08.T07, F03.T08, F03.T09, F02.T20), `previous-files.json` (hash precedenti dei
  file .claude modificati), handoff `output/formale-drenaggio-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. `isolation.cjs` («eventualmente» in decisione.md) non è tra gli outputs: se serve,
fermarsi e chiedere. `tests/grant-state.test.cjs` è input: si esegue e non si modifica.
`tests/delivery-guards.test.cjs` (dalla PR 7, `.icm/formale-stato/02_delivery`) copre i rifiuti di authorize, discard, review isolata ed enforceWorker isolato di delivery.cjs: si esegue soltanto, non si modifica e non è fra gli outputs.

## Test mirati
`node --test tests/drain.test.cjs tests/supervise.test.cjs tests/isolation-boundary.test.cjs tests/grant-state.test.cjs tests/delivery-guards.test.cjs tests/delivery-check.test.cjs`

## Criteri
Quelli di decisione.md, inclusi i rinvii alla macchina dell'utente (Sandlock reale, MXC, taskkill e junction su
Windows reale; Docker escluso); CRAP < 10, mutanti e coppie dryer motivati. Verify:
`node .claude/routing/quality-receipt.cjs check .icm/formale-drenaggio/01_drenaggio --tests <i sei test>`.

## Arresto
Fermarsi quando i test mirati passano. Se serve modificare un input o un file fuori dagli outputs, fermarsi e
chiedere. Non eseguire icm.cjs check né la suite completa.
