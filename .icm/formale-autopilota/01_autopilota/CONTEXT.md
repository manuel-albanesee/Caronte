# 01_autopilota - autopilota con stato transazionale (PR 14; P06b, R7; T27, T28, T29, T32)

Run `.icm/formale-autopilota/run.json` (runId `formale-autopilota-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (stato v2, withLock, commitIf, impronta, transizioni, migrazione, errore dell'hook Stop).

## Scopo
Stato v2 con `revision`, `stopEpoch`, `policyDigest`, worktree, sessione e limiti; ogni scrittura sotto `state.withLock`
(250 ms per l'hook Stop, 1000 ms per prompt e CLI) e `commitIf` su revision e stopEpoch letti: uno stop concorrente vince.
Impronta con la policy e worktree pulito anche dai non tracciati non ignorati, elencati per nome nel rifiuto.
Transizioni, migrazione da v1 ed errore interno dell'hook Stop come da decisione. Rinviati tetto token e nuova verifica
dell'autorizzazione (PR 15 e 16).

## Chi scrive cosa
- implementazione-sonnet: `tests/autopilot-v2.test.cjs`, `tests/autopilot.test.cjs`, `tests/autopilot-hook.test.cjs` (adattato allo stato v2), `tests/fixtures/formal/findings.json`,
  `tests/formal-baseline-tools.test.cjs`, `docs/Caronte_Autopilota.md`, `formal/properties.json` (F10; T27, T28, T29, T32),
  `previous-files.json` (hash precedenti dei file .claude modificati), handoff `output/formale-autopilota-001/handoff.md`
  (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/autopilot.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-autopilota/01_autopilota --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/autopilot-v2.test.cjs tests/autopilot.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot-hook.test.cjs" --receipt .icm/formale-autopilota/01_autopilota .claude/routing/autopilot.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`. `docs/Caronte_Autopilota.md` e documentazione (esente da mutator).

## Test mirati
`node --test tests/autopilot-v2.test.cjs tests/autopilot.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot-hook.test.cjs`

## Criteri
Quelli di decisione.md, punti 1-5: stop sempre a off con stopEpoch aumentato; prompt comune annulla pending e mette in pausa on;
evento Stop ripetuto senza effetto; policy, worktree o limiti cambiati portano a off; transcript ambiguo mette in pausa;
confronto fallito senza scrittura ne continuazione; pending v1 annullato, on e waiting v1 in pausa; errore dell'hook Stop
mai continuato. CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-autopilota/01_autopilota --tests <i quattro test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
