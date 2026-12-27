# 01_contratti - contratti, configurazione, audit e doctor (PR 6, P01, T02)

Run `.icm/formale-contratti/run.json` (runId `formale-contratti-001`). Comandi dalla root.
Fonte unica: `input/decisione.md` (API, schema FIELDS, codici, messaggi esatti). Solo osservazione.

## Scopo
Moduli puri in `.claude/routing/formal/`, CLI `formal-cli.cjs` (accanto a `isolate-cli.cjs`, root), ramo
`formal` in `caronte.cjs` (`caronte formal doctor [--json]`, uscite 0/1/2). Nessun hook cambia esito.

## Chi scrive cosa
- Orchestratore (riservato .claude/**): `.claude/routing/formal/{config,contracts,audit,doctor}.cjs`; poi
  `output/review.json` (`quality-receipt.cjs review .icm/formale-contratti/01_contratti --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/formal-config.test.cjs tests/formal-contracts.test.cjs tests/formal-doctor.test.cjs" --receipt .icm/formale-contratti/01_contratti <file di codice della fase>`.
- implementazione-sonnet: i tre test, `formal-cli.cjs`, `caronte.cjs` (riga d'uso e ramo), `install.cjs` e
  `tests/kit-extra-assets.test.cjs` solo se servono per distribuire `.claude/routing/formal/**` e formal-cli.cjs
  (`.claude/formal.local.json` mai distribuito), `formal/properties.json` (F02.casi.T02, F09.casi.T01),
  `docs/Caronte_Formale.md` (nota breve), `previous-files.json` (hash precedenti dei file distribuiti modificati),
  handoff `output/formale-contratti-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## File esatti
Solo gli outputs del manifest.

## Test mirati
`node --test tests/formal-config.test.cjs tests/formal-contracts.test.cjs tests/formal-doctor.test.cjs`

## Criteri
Quelli di decisione.md: casi F02 T02 in observe ed enforce deterministici su 3 chiamate, tabella compose
3x3x3 (deny storico mai allow), digest a vettori fissi, limiti 64 KiB+1 e profondità 5, audit senza campi
estranei e mai eccezioni, doctor 0/1/2 e --json; CRAP < 10, mutanti e coppie dryer motivati. Verify:
`node .claude/routing/quality-receipt.cjs check .icm/formale-contratti/01_contratti --tests <i tre test>`.

## Arresto
Fermarsi quando i test mirati passano. Non eseguire icm.cjs check né la suite completa. Il divieto di off
dopo enforce è rinviato a PR 7: non implementarlo.
