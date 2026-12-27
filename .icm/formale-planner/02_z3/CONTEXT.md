# 02_z3 - planner con Z3 obbligatorio (PR 18; P08; F01, F07: T18)

Run `.icm/formale-planner/run.json` (runId `formale-planner-001`). Comandi dalla root. Dipende da `01_piano`.
Input: `../input/decisione.md` (punti 3-7) e `../01_piano/output/formale-planner-001/handoff.md` (API di plan.cjs).
Vincolo dell'utente: Z3 sempre, per ogni piano; se manca, scade o risponde unknown il piano e bloccato.

## Scopo
Vincoli SMT generati solo dal codice, nomi `cN`, nessun identificativo del piano nel testo (inizio, orizzonte, scadenza,
dipendenze, esclusione tra scrittori dello stesso worktree e tra prenotazioni condivise, profilo, budget). Z3 dal solo
manifest di formal-tools, checksum ricontrollato prima dell'avvio, senza shell, ambiente vuoto, durata, memoria e output
limitati, nessun download implicito. Solo FV_PLAN_SAT con testimone ricontrollato ammette; FV_PLAN_UNSAT riporta il core;
FV_Z3_UNKNOWN, TIMEOUT, CRASH, OUTPUT, WITNESS, MISSING, ALTERED bloccano. Gate ICM: `enforce` nega, `observe` avvisa e
registra; deleghe senza ICM invariate. Ripianificazione entro `maxReplans` (FV_PLAN_FROZEN, FV_PLAN_REPLAN_LIMIT).

## Chi scrive cosa
- implementazione-sonnet: `formal-cli.cjs`, `tools/formal-tools/formal-tools.cjs`, `tests/planner-z3.test.cjs`,
  `tests/formal-doctor.test.cjs`, `docs/Caronte_Formale.md`, `formal/properties.json` (F01, F07.T18),
  `previous-files.json`, handoff `output/formale-planner-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`),
  `.github/workflows/tests.yml` (installa Z3 nel job `test`: in CI i test con il programma vero non si saltano).
- Orchestratore (riservato .claude/**): `.claude/routing/formal/planner.cjs`, `.claude/routing/icm.cjs`,
  `.claude/routing/formal/doctor.cjs`, `.claude/routing/formal/z3.cjs` (avvio di Z3: `locateZ3`, `runZ3`; separato da
  planner.cjs perche doctor.cjs non dipenda dal planner); poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-planner/02_z3 --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/planner-z3.test.cjs tests/formal-doctor.test.cjs" --receipt .icm/formale-planner/02_z3 .claude/routing/formal/planner.cjs .claude/routing/icm.cjs .claude/routing/formal/doctor.cjs .claude/routing/formal/z3.cjs formal-cli.cjs tools/formal-tools/formal-tools.cjs`.

## File esatti
Solo gli outputs del manifest. Input in sola lettura; `plan.cjs` di 01 non si modifica qui. Documentazione e workflow CI (configurazione) esenti da mutator.

## Test mirati
`node --test tests/planner-z3.test.cjs tests/formal-doctor.test.cjs`

## Criteri
Quelli di decisione.md: ogni esito FV_PLAN_* e FV_Z3_* coperto, testimone ricontrollato, nessun identificativo nel testo
SMT, gate enforce e observe, ripianificazione congelata; Z3 assente o alterato blocca; CRAP < 10, mutanti e coppie dryer
motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-planner/02_z3 --tests <i due test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
