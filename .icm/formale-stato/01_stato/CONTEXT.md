# 01_stato - state.cjs: lock, generazione e journal (PR 7, P03)

Run `.icm/formale-stato/run.json` (runId `formale-stato-001`). Comandi dalla root.
Fonte unica: `input/decisione.md`, sezione «state.cjs». Richiede PR 6 (validateGrant in contracts.cjs).

## Scopo
Modulo `.claude/routing/state.cjs` con readGrant, withGrantLock, transition, registro e comando
`resume --confirm <generation>`, senza integrazione in delivery.cjs (fase 02).

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/state.cjs`; poi `output/review.json`
  (`quality-receipt.cjs review .icm/formale-stato/01_stato --base <commit di base>`) e `output/quality.json`:
  `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/grant-state.test.cjs" --receipt .icm/formale-stato/01_stato .claude/routing/state.cjs`.
- implementazione-sonnet: `tests/grant-state.test.cjs` e handoff `output/formale-stato-001/handoff.md`
  (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. state.cjs è output solo di questa fase: la 02 non lo modifica.

## Test mirati
`node --test tests/grant-state.test.cjs`

## Criteri
Quelli di decisione.md: pid vivo con data vecchia non rubato, pid morto recuperato, EPERM/EBUSY ritentati,
chiavi duplicate rifiutate, migrazione v1, compattazione oltre 256 KB, sospensione e resume, attesa limitata
a 1000 ms con FV_BUSY; serializzazione canonica; CRAP < 10, mutanti e coppie dryer motivati. Verify:
`node .claude/routing/quality-receipt.cjs check .icm/formale-stato/01_stato --tests tests/grant-state.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano. Non eseguire icm.cjs check né la suite completa. Fixture in directory
temporanee (cpSync con dereference: true).
