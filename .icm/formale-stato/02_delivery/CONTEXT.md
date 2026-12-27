# 02_delivery - integrazione di state.cjs in delivery.cjs (PR 7; R1, R2a, R2b; T03-T06)

Run `.icm/formale-stato/run.json` (runId `formale-stato-001`). Dipende da 01_stato (check valido).
Fonte unica: `input/decisione.md`, sezioni «authorize», «bind», «review, discard, check, remove», «Test».

## Scopo
authorize, bindWorker (CAS sotto lock), review/discard (review.json e rilascio nella stessa sezione), check e
remove via readGrant; messaggi esatti di decisione.md; registri aggiornati.

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/delivery.cjs`; poi `output/review.json`
  (`quality-receipt.cjs review .icm/formale-stato/02_delivery --base <commit di base>`) e `output/quality.json`:
  `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/grant-concurrency.test.cjs tests/delivery-equivalence.test.cjs tests/formal-baseline-routing.test.cjs tests/mutants-deliv.test.cjs tests/delivery-node-ts.test.cjs tests/isolation-wiring.test.cjs tests/delivery-guards.test.cjs" --receipt .icm/formale-stato/02_delivery .claude/routing/delivery.cjs`.
- implementazione-sonnet: `tests/grant-concurrency.test.cjs`, `tests/fixtures/delivery-golden-generate.cjs` e
  `tests/delivery-node-ts.test.cjs` (solo formato di active.json; `tests/delivery-equivalence.test.cjs` e
  `tests/fixtures/delivery-golden.json` non cambiano), `tests/formal-baseline-routing.test.cjs`,
  `tests/fixtures/formal/findings.json` (R1, R2a, R2b corretto), `formal/properties.json` (F01.T03, F01.T04,
  F02.T05, F02.T06), `previous-files.json` (hash precedente di delivery.cjs), `tests/delivery-guards.test.cjs`
  (nuovo: rami di authorize, discard e review isolata), handoff
  `output/formale-stato-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest. `.claude/routing/state.cjs` è di 01_stato: qui si legge e non si modifica.

## Test mirati
`node --test tests/grant-concurrency.test.cjs tests/delivery-equivalence.test.cjs tests/formal-baseline-routing.test.cjs tests/mutants-deliv.test.cjs tests/delivery-node-ts.test.cjs tests/isolation-wiring.test.cjs tests/delivery-guards.test.cjs`
I sette file: `tests/grant-concurrency.test.cjs`, `tests/delivery-equivalence.test.cjs`,
`tests/formal-baseline-routing.test.cjs`, `tests/mutants-deliv.test.cjs`, `tests/delivery-node-ts.test.cjs`,
`tests/isolation-wiring.test.cjs`, `tests/delivery-guards.test.cjs`. Motivo: i test di concorrenza non esercitano i
rifiuti di authorize, discard e la revisione isolata; `tests/delivery-guards.test.cjs` (nuovo) li copre;
`tests/mutants-deliv.test.cjs` e `tests/isolation-wiring.test.cjs` si eseguono soltanto (non sono outputs).

## Criteri
Quelli di decisione.md: T03 un solo allow con barriera in ordine normale e invertito, T04, T05 evento tardivo,
T06 kill prima e dopo il rename, stress 50 giri e 600 incrementi sotto 20 s; CRAP < 10, mutanti e coppie
dryer motivati. Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-stato/02_delivery --tests <i sette test mirati>`.

## Arresto
Fermarsi quando i test mirati passano. Se serve cambiare state.cjs o un'altra suite, fermarsi e chiedere.
Non eseguire icm.cjs check né la suite completa.
