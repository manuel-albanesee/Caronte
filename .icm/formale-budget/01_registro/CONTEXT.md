# 01_registro - registro delle prenotazioni di token (PR 15; P07; F07: T17, T29)

Run `.icm/formale-budget/run.json` (runId `formale-budget-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (punti 1-6 e 8: registro, limite e quote, transizioni, modalita, lock, prove).

## Scopo
Un registro per run (hash di sessione) in `<git-common-dir>/caronte-budget/<run>.json`, condiviso tra i worktree,
scritto in modo atomico sotto il proprio lock, solo hash e numeri. reserve ammessa solo se C + R + q <= L; stesso ID e
contenuto idempotente, contenuto diverso conflitto; timeout trattiene; settle solo con consumo osservato; cancel solo con
prova di mancato uso; consumo oltre quota registrato per intero e ammissioni sospese. `report` non nega mai (eccedente
con quota 0), `reserve` nega; registro illeggibile: `reserve` nega, `report` avvisa.

## Chi scrive cosa
- implementazione-sonnet: `tests/budget.test.cjs`, `tests/budget-model.test.cjs`, `tests/formal-config.test.cjs`,
  `docs/Caronte_Formale.md`, `formal/properties.json` (F07.T17, T29), `previous-files.json` (hash precedenti dei file
  .claude modificati), handoff `output/formale-budget-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/formal/budget.cjs`, `.claude/routing/formal/config.cjs`;
  poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-budget/01_registro --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/budget.test.cjs tests/budget-model.test.cjs tests/formal-config.test.cjs tests/budget-integration.test.cjs" --receipt .icm/formale-budget/01_registro .claude/routing/formal/budget.cjs .claude/routing/formal/config.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`. Documentazione esente da mutator.

## Test mirati
`node --test tests/budget.test.cjs tests/budget-model.test.cjs tests/formal-config.test.cjs tests/budget-integration.test.cjs`
Motivo di `tests/budget-integration.test.cjs`: la fase 02 ha esteso `.claude/routing/formal/budget.cjs`, quindi la
ricevuta della 01 si rifa sul contenuto finale con i test che coprono anche le funzioni nuove; non e un output della 01.

## Criteri
Quelli di decisione.md: casi F07 T17 T29 (ammissione, idempotenza, conflitto, timeout, settle, cancel, sospensione,
report e reserve, registro illeggibile, minore tra limite registrato e configurato); CRAP < 10, mutanti e coppie dryer
motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-budget/01_registro --tests tests/budget.test.cjs tests/budget-model.test.cjs tests/formal-config.test.cjs tests/budget-integration.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa. Nessun collegamento a delega o telemetria: e la fase 02.
