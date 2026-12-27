# 01_piano - schema e validazione del piano (PR 17; P08; F01, F07: T18)

Run `.icm/formale-planner/run.json` (runId `formale-planner-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (punti 1, 2, 5 per il validatore del testimone, 8).

## Scopo
Il piano sta in `plan.dag.json` accanto a `run.json`, indicato dal campo facoltativo `formalPlan`; se manca si ricava dal
manifest (una fase un task, durata 1, scrittura nel worktree `main`, profilo e dipendenze della fase). Schema v1
`{schemaVersion, planId, horizon?, maxCost?, tasks: [...]}`: campi sconosciuti, duplicati, riferimenti mancanti, cicli e
troppi task danno FV_PLAN_INVALID prima di ogni compilazione. Validatore JS del testimone indipendente dal solver.
L'enumerazione esaustiva sta solo in `tests/helpers/plan-enumerate.cjs`, non nel codice distribuito. Nessuna chiamata Z3 qui.

## Chi scrive cosa
- implementazione-sonnet: `tests/plan.test.cjs`, `tests/helpers/plan-enumerate.cjs`, `formal/properties.json`
  (F01, F07.T18), `previous-files.json` (hash precedenti dei file .claude modificati), handoff
  `output/formale-planner-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/formal/plan.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-planner/01_piano --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/plan.test.cjs" --receipt .icm/formale-planner/01_piano .claude/routing/formal/plan.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`.

## Test mirati
`node --test tests/plan.test.cjs`

## Criteri
Quelli di decisione.md: ogni causa di FV_PLAN_INVALID coperta; piano ricavato dal manifest uguale alle fasi; validatore
del testimone concorde con l'enumerazione esaustiva sui piani piccoli; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-planner/01_piano --tests tests/plan.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
