# 01_divisione - divisione di enforceWorker e review in delivery.cjs (PR 5)

Run `.icm/formale-divisione/run.json` (runId `formale-divisione-001`). Comandi dalla root.
Fonte unica: `input/decisione.md`. Nessun cambio di comportamento.

## Scopo
enforceWorker diventa dispatcher e review si divide nelle funzioni elencate in decisione.md; la prova di
equivalenza confronta la versione divisa con golden generate dalla versione di base.

## Chi scrive cosa
- Orchestratore (file riservato .claude/**): `.claude/routing/delivery.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-divisione/01_divisione --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/delivery-equivalence.test.cjs tests/isolation-candidate.test.cjs tests/formal-baseline-routing.test.cjs" --receipt .icm/formale-divisione/01_divisione .claude/routing/delivery.cjs`.
- implementazione-sonnet: `tests/delivery-equivalence.test.cjs`, `tests/fixtures/delivery-golden-generate.cjs`,
  `tests/fixtures/delivery-golden.json` (generata PRIMA della modifica a delivery.cjs), `previous-files.json`
  (sidebarHashes: hash sha256 di delivery.cjs alla base), handoff `output/formale-divisione-001/handoff.md`
  (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. Le suite esistenti (isolation-candidate, isolation-wiring, isolated-delivery,
attempts-hook, policy, delivery-node-ts) non si toccano.

## Test mirati
`node --test tests/delivery-equivalence.test.cjs tests/isolation-candidate.test.cjs tests/formal-baseline-routing.test.cjs`

## Criteri
Quelli di decisione.md: matrice e casi di review della prova di equivalenza, ordine dei dinieghi invariato,
bindWorker unico punto di scrittura, review.json scritto prima del rilascio di active.json, CRAP < 10, mutanti
sopravvissuti motivati, coppie dryer motivate. R1, R2a, R2b restano aperti. Verify:
`node .claude/routing/quality-receipt.cjs check .icm/formale-divisione/01_divisione --tests <i tre test>`.

## Arresto
Fermarsi quando i test mirati passano. Non eseguire icm.cjs check né la suite completa. Se un golden diverge,
fermarsi e riportare il caso: non aggiornare il golden per farlo passare.
