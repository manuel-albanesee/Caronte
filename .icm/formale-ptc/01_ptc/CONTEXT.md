# 01_ptc - contratto di autorizzazione della PTC (PR 10; P05; R4; T10-T12, T30)

Run `.icm/formale-ptc/run.json` (runId `formale-ptc-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (API di authorize.cjs, messaggi, nomi riservati, limiti, test F04).

## Scopo
authorize.cjs riprende da ptc-local.cjs denylist, normalizeInput, inside, secure, trySecure senza cambiarne il
comportamento e aggiunge authorizedFingerprint e bindingComplete; handle, store e cache trattano DENIED e voci
assenti; createSession senza binding completo non memorizza; release solo dal proprietario.

## Chi scrive cosa
- implementazione-sonnet: `tools/ptc-local/authorize.cjs`, `tools/ptc-local/ptc-local.cjs`,
  `tools/ptc-local/handles.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `tests/ptc-authorize.test.cjs`,
  `tests/fixtures/formal/findings.json` (R4 corretto),
  `formal/properties.json` (F04.T10, T11, T12, T30), `previous-files.json`, handoff
  `output/formale-ptc-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore: `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-ptc/01_ptc --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/ptc-authorize.test.cjs tests/formal-baseline-tools.test.cjs tests/ptc-cache.test.cjs tests/ptc-handles.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-local.test.cjs tests/ptc-local-mutants.test.cjs tests/ptc-telemetry.test.cjs tests/ptc-matrix.test.cjs" --receipt .icm/formale-ptc/01_ptc tools/ptc-local/authorize.cjs tools/ptc-local/ptc-local.cjs tools/ptc-local/handles.cjs tools/ptc-local/ptc-mcp-server.cjs`.

## File esatti
Solo gli outputs del manifest. `tools/ptc-local/recipes.cjs` e input (non si modifica).

## Test mirati
`node --test tests/ptc-authorize.test.cjs tests/formal-baseline-tools.test.cjs tests/ptc-cache.test.cjs tests/ptc-handles.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-local.test.cjs tests/ptc-local-mutants.test.cjs tests/ptc-telemetry.test.cjs tests/ptc-matrix.test.cjs`

## Criteri
Quelli di decisione.md: suite PTC esistenti verdi e messaggi invariati, nessuna risposta al modello cresce,
F04 T10 T11 T12 T30 coperti; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-ptc/01_ptc --tests <i nove test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa. Rinvii (junction e ADS su Windows reale) fuori scope.
