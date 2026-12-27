# 01_apply - apply legato a prove correnti (PR 12; P06; T14, T15, T16, T31)

Run `.icm/formale-apply/run.json` (runId `formale-apply-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (expected, ricevuta v2, noTestsReason, report, journal, NOOP, test F06).

## Scopo
applyLocked rilegge la policy host dopo il lock; ricevuta e report legati a tentativo, policy, test e criteri;
revisore diverso dal produttore; journal con prove e NOOP storico che non soddisfa ICM; delivery.cjs ricava l'esito
ICM solo da icm.valid sul worktree effettivo. Conferma, scope, lock e indice invariati.

## Chi scrive cosa
- implementazione-sonnet: `isolated-delivery.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`,
  `tests/delivery-check.test.cjs`, `formal/properties.json` (F06.T14, T15, T16, T31), `previous-files.json` (hash precedenti dei file .claude
  modificati), handoff `output/formale-apply-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/delivery.cjs`, `.claude/routing/CONSEGNA.md`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-apply/01_apply --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/apply-binding.test.cjs tests/isolated-delivery.test.cjs tests/delivery-guards.test.cjs tests/delivery-check.test.cjs" --receipt .icm/formale-apply/01_apply isolated-delivery.cjs .claude/routing/delivery.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`. CONSEGNA.md e documentazione (esente da mutator).
`tests/delivery-guards.test.cjs` (dalla PR 7, `.icm/formale-stato/02_delivery`) copre i rifiuti di authorize, discard, review isolata ed enforceWorker isolato di delivery.cjs: si esegue soltanto, non si modifica e non è fra gli outputs.
`tests/delivery-check.test.cjs` (dalla PR 9, comando check) riceve qui i test di revisione e applicazione isolata (F06 T14, T16, T31): è fra gli outputs.

## Test mirati (quattro)
`node --test tests/apply-binding.test.cjs tests/isolated-delivery.test.cjs tests/delivery-guards.test.cjs tests/delivery-check.test.cjs`

## Criteri
Quelli di decisione.md: casi F06 T14 T15 T16 T31; ogni diniego lascia impronte e indice invariati; file estraneo
intatto; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-apply/01_apply --tests <i quattro test mirati>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
