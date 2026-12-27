# 01_stamp - validita ICM legata alle regole (PR 11; P06; R5; T13)

Run `.icm/formale-stamp/run.json` (runId `formale-stamp-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (stage.rules, rulesSnapshot, verifyFiles, stamp v2, messaggi, test F05 T13).

## Scopo
Lo stamp v2 lega la ricevuta a file, file del verify, regole della policy e signature delle dipendenze; la ricevuta
v2 si confronta per intero in ogni modalita (correzione R5); la v1 resta leggibile: valida con legacy in
osservazione, rifiutata in enforce; TaskCompleted avvisa su stderr per le v1. Run chiusi non riscritti.

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/icm.cjs`, `.claude/hooks/icm-task.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-stamp/01_stamp --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/icm-stamp.test.cjs tests/formal-baseline-tools.test.cjs" --receipt .icm/formale-stamp/01_stamp .claude/routing/icm.cjs .claude/hooks/icm-task.cjs`.
- implementazione-sonnet: `tests/icm-stamp.test.cjs`, `tests/formal-baseline-tools.test.cjs`,
  `tests/fixtures/formal/findings.json` (R5 fuori da knownDefect), `formal/properties.json` (F05.T13),
  `previous-files.json` (hash precedenti dei file .claude modificati), handoff
  `output/formale-stamp-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`.

## Test mirati
`node --test tests/icm-stamp.test.cjs tests/formal-baseline-tools.test.cjs`

## Criteri
Quelli di decisione.md: casi F05 T13 (input, contratto, output, file del verify, regola dichiarata, policy.json
senza rules, ricevuta v1 in osservazione e in enforce, rules non valide); CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-stamp/01_stamp --tests <i due test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa; nessuna riverifica in massa dei run chiusi.
