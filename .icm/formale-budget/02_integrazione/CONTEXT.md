# 02_integrazione - collegamento del registro (PR 16; P07, R6; F07: T17, T29; F10: T29)

Run `.icm/formale-budget/run.json` (runId `formale-budget-001`). Comandi dalla root. Dipende da `01_registro`.
Input: `../input/decisione.md` (punti 5, 6, 7) e `../01_registro/output/formale-budget-001/handoff.md` (API del registro).

## Scopo
Prima la prenotazione, poi la delega, lock mai annidati; delega rifiutata con certezza: prenotazione annullata; esito
incerto: quota trattenuta. Prove di consumo (misurato, stimato, ignoto, duplicato) da telemetria. Autopilota,
`caronte formal budget`, doctor. R6a: posizione nel log al posto dell'istante. R6b: con policy.json illeggibile il
coordinatore non legge e non scrive fuori da `.claude/routing`. Le deleghe esistenti non cambiano in modalita `report`.
Il modulo nuovo `.claude/routing/budget-usage.cjs` collega gli hook (validate-agent-brief, record-telemetry,
coordinator-budget) al registro.

## Chi scrive cosa
- implementazione-sonnet: `formal-cli.cjs`, `tests/budget-integration.test.cjs`, `tests/formal-baseline-tools.test.cjs`,
  `tests/budget.test.cjs`, `tests/autopilot.test.cjs`, `tests/autopilot-v2.test.cjs`, `tests/ptc-local-budget.test.cjs`,
  `tests/formal-doctor.test.cjs`, `tests/attempts-hook.test.cjs` (due test che provano nel processo l’avviso di budget restituito da `hookOutput` di `validate-agent-brief.cjs`),
  `tests/fixtures/formal/findings.json`, `docs/Caronte_Formale.md`, `docs/Caronte_Autopilota.md`,
  `docs/Caronte_PTC_Locale_Contratto.md`, `formal/properties.json` (F07.T17, T29; F10.T29), `previous-files.json`,
  handoff `output/formale-budget-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/delivery.cjs`, `.claude/routing/telemetry.cjs`,
  `.claude/routing/autopilot.cjs`, `.claude/routing/policy.cjs`, `.claude/hooks/record-telemetry.cjs`,
  `.claude/hooks/coordinator-budget.cjs`, `.claude/routing/budget-usage.cjs`,
  `.claude/routing/formal/budget.cjs`, `.claude/routing/state.cjs`, `.claude/hooks/validate-agent-brief.cjs`; poi
  `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-budget/02_integrazione --base <commit di base>`)
  e `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/budget-integration.test.cjs tests/budget.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot.test.cjs tests/autopilot-v2.test.cjs tests/ptc-local-budget.test.cjs tests/formal-doctor.test.cjs tests/delivery-guards.test.cjs tests/attempts-hook.test.cjs" --receipt .icm/formale-budget/02_integrazione .claude/routing/delivery.cjs .claude/routing/telemetry.cjs .claude/routing/autopilot.cjs .claude/routing/policy.cjs .claude/hooks/record-telemetry.cjs .claude/hooks/coordinator-budget.cjs .claude/routing/budget-usage.cjs .claude/routing/formal/budget.cjs .claude/routing/state.cjs .claude/hooks/validate-agent-brief.cjs formal-cli.cjs`.

## File esatti
Solo gli outputs del manifest. Input in sola lettura. `.claude/routing/formal/budget.cjs`, `.claude/routing/state.cjs` e
`tests/budget.test.cjs` sono anche output di `01_registro`: qui si toccano solo per il collegamento, senza cambiare l'API
descritta nell'handoff di 01; modificarli invalida la ricevuta di 01, che va riverificata prima del check di questa fase.
`tests/policy.test.cjs` e `.claude/routing/formal/doctor.cjs` non si modificano (doctor.cjs non è fra gli outputs). Documentazione e fixture esenti da mutator.
`tests/delivery-guards.test.cjs` (dalla PR 7, `.icm/formale-stato/02_delivery`) copre i rifiuti di authorize, discard, review isolata ed enforceWorker isolato di delivery.cjs: si esegue soltanto, non si modifica e non è fra gli outputs.

## Test mirati
`node --test tests/budget-integration.test.cjs tests/budget.test.cjs tests/formal-baseline-tools.test.cjs tests/autopilot.test.cjs tests/autopilot-v2.test.cjs tests/ptc-local-budget.test.cjs tests/formal-doctor.test.cjs tests/delivery-guards.test.cjs tests/attempts-hook.test.cjs`

## Criteri
Quelli di decisione.md: ordine prenotazione-delega senza lock annidati, annullamento e trattenuta, quattro prove di
consumo, R6a, R6b, comando budget e doctor; `tests/autopilot-v2.test.cjs` (modificato, fra gli outputs) verde; CRAP < 10, mutanti e coppie
dryer motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-budget/02_integrazione --tests <i nove test mirati>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
