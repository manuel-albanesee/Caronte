# 01_volo - operazioni in volo in state.cjs e delivery.cjs (PR 8; P04; T07, T20)

Run `.icm/formale-volo/run.json` (runId `formale-volo-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (API, dati, messaggi FV_STALE/FV_LIMIT/FV_BUSY, test F08 T07 e F02 T20).

## Scopo
inFlight e procs in active.json aggiornati in transition sotto il lock; begin sostituisce bind in enforceWorker;
record-telemetry.cjs completa (PostToolUse, PostToolUseFailure, PermissionDenied) e riconcilia (SubagentStop,
SessionEnd); processo con supervisore morto cessato solo con prova, altrimenti sospensione.

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/state.cjs`, `.claude/routing/delivery.cjs`,
  `.claude/routing/formal/contracts.cjs`, `.claude/hooks/record-telemetry.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-volo/01_volo --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/inflight.test.cjs tests/grant-state.test.cjs tests/formal-contracts.test.cjs tests/delivery-guards.test.cjs" --receipt .icm/formale-volo/01_volo .claude/routing/state.cjs .claude/routing/delivery.cjs .claude/routing/formal/contracts.cjs .claude/hooks/record-telemetry.cjs`.
- implementazione-sonnet: `tests/inflight.test.cjs`, `formal/properties.json` (F08.T07, F02.T20),
  `previous-files.json` (hash precedenti dei file .claude modificati), handoff
  `output/formale-volo-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. `tests/grant-state.test.cjs` e `tests/formal-contracts.test.cjs` sono input (non si modificano).
`tests/delivery-guards.test.cjs` (dalla PR 7, `.icm/formale-stato/02_delivery`) copre i rifiuti di authorize, discard, review isolata ed enforceWorker isolato di delivery.cjs: si esegue soltanto, non si modifica e non è fra gli outputs.

## Test mirati
`node --test tests/inflight.test.cjs tests/grant-state.test.cjs tests/formal-contracts.test.cjs tests/delivery-guards.test.cjs`

## Criteri
Quelli di decisione.md: Begin prima del permesso e chiusura una sola volta per tool_use_id, duplicati e tardivi
senza scrittura, Begin paralleli fuori ordine, evento perso riconciliato da SubagentStop, tetto 64, mediana di
begin sotto 20 ms su 50 chiamate, riavvio con journal troncato, pid morto tolto e pid vivo sospeso; CRAP < 10,
mutanti e coppie dryer motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-volo/01_volo --tests <i quattro test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check né la suite completa.
