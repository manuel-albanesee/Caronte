# 02_integrazione - collegamento del registro (PR 16; P07, R6; F07: T17, T29; F10: T29)

Run `.icm/formale-budget/run.json` (runId `formale-budget-001`). Comandi dalla root. Dipende da `01_registro`.
Input: `../input/decisione.md` (punti 5, 6, 7) e `../01_registro/output/formale-budget-001/handoff.md` (API del registro).

## Scopo
Prima la prenotazione, poi la delega, lock mai annidati; delega rifiutata con certezza: prenotazione annullata; esito
incerto: quota trattenuta. Prove di consumo (misurato, stimato, ignoto, duplicato) da telemetria. Autopilota,
`caronte formal budget`, doctor. R6a: posizione nel log al posto dell'istante. R6b: con policy.json illeggibile il
coordinatore non legge e non scrive fuori da `.claude/routing`. Le deleghe esistenti non cambiano in modalita `report`.

## Chi scrive cosa
- implementazione-sonnet: `formal-cli.cjs`, `tests/budget-integration.test.cjs`, `tests/formal-baseline-tools.test.cjs`,
  `tests/policy.test.cjs`, `tests/fixtures/formal/findings.json`, `docs/Caronte_Formale.md`, `docs/Caronte_Autopilota.md`,
  `formal/properties.json` (F07.T17, T29; F10.T29), `previous-files.json`, handoff `output/formale-budget-001/handoff.md`
  (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/delivery.cjs`, `.claude/routing/telemetry.cjs`,
  `.claude/routing/autopilot.cjs`, `.claude/routing/policy.cjs`, `.claude/hooks/record-telemetry.cjs`,
  `.claude/hooks/coordinator-budget.cjs`, `.claude/routing/formal/doctor.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-budget/02_integrazione --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/budget-integration.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot-v2.test.cjs" --receipt .icm/formale-budget/02_integrazione .claude/routing/delivery.cjs .claude/routing/telemetry.cjs .claude/routing/autopilot.cjs .claude/routing/policy.cjs .claude/hooks/record-telemetry.cjs .claude/hooks/coordinator-budget.cjs .claude/routing/formal/doctor.cjs formal-cli.cjs`.

## File esatti
Solo gli outputs del manifest. Input in sola lettura; il registro di 01 non si modifica qui. Documentazione e fixture
esenti da mutator.

## Test mirati
`node --test tests/budget-integration.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot-v2.test.cjs`

## Criteri
Quelli di decisione.md: ordine prenotazione-delega senza lock annidati, annullamento e trattenuta, quattro prove di
consumo, R6a, R6b, comando budget e doctor; `tests/autopilot-v2.test.cjs` invariato e verde; CRAP < 10, mutanti e coppie
dryer motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-budget/02_integrazione --tests <i tre test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
