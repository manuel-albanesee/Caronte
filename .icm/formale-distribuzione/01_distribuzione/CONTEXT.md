# 01_distribuzione - distribuzione, ripristino e scenario completo (PR 19; P09; T19, T21, T22)

Run `.icm/formale-distribuzione/run.json` (runId `formale-distribuzione-001`). Comandi dalla root. Fase unica, nessuna dipendenza.
Fonte unica: `../input/decisione.md` (punti 1-4). Vincolo dell'utente: TLA+ e Z3 obbligatori, installati sulla macchina, sempre usati.

## Scopo
`extraAssets` di `install.cjs` aggiunge `tools/formal-tools/formal-tools.cjs`, `tools/formal-tools/zip.cjs` e
`docs/Caronte_Formale.md`; `formal/` resta fuori dal progetto consumatore. `formal-setup.cjs` espone `planFormal` e
`setupFormal` con `tools` iniettabile, chiamati solo dalla CLI di install-project e di update (mai da hook o avvio sessione);
errore di scaricamento: riepilogo ed exitCode 1 con i file del kit installati; `--verify` richiede Z3 e il jar TLA+, Java
assente e solo un avviso; `--dry-run` riporta `planned`. `caronte rollback [<backup>] [--dry-run]` in `rollback.cjs`, manifest
di backup v2 `{version: 2, createdAt, entries: [{path, existed, installed}]}`; rifiuti prima di ogni scrittura ROLLBACK_NONE,
ROLLBACK_PATH, ROLLBACK_LEGACY, ROLLBACK_CHANGED, ROLLBACK_ACTIVE, nessun `--force`, gia ripristinato esce 0; non tocca
dipendenze della macchina ne stato di deleghe, budget e autopilota.
Riga di comando divisa: la funzione `cli` di `install.cjs` e divisa in funzioni piccole provate nel processo da
`tests/install-cli.test.cjs`; `install` resta invariata e le impronte del backup le aggiunge `installRecorded` a
installazione riuscita; `caronte update` passa da `caronte.cjs` al nuovo modulo `update-cli.cjs`;
`tools/formal-tools/formal-tools.cjs` e provato nel processo da `tests/formal-tools.test.cjs`, gia esistente e non modificato
(non e un output).

## Chi scrive cosa
- implementazione-sonnet: `install.cjs`, `auto-update.cjs`, `caronte.cjs`, `rollback.cjs`, `formal-setup.cjs`,
  `update-cli.cjs`, `tools/formal-tools/formal-tools.cjs`, `tests/install-distribution.test.cjs` (F09 T19, F09 T21, T22 con
  undici controlli, uno per proprieta F01-F11, ogni passo in un nuovo processo Node in un repository Git temporaneo),
  `tests/install-cli.test.cjs` (funzioni della riga di comando e `update-cli.cjs` provate nel processo),
  `tests/kit-extra-assets.test.cjs` (allineato alla nuova distribuzione), `docs/Caronte_Formale.md` (codici d'errore,
  capacita per backend, installazione e ripristino), `README.md` (inglese), `README.it.md` (italiano),
  `docs/decisioni/distribuzione-strumenti-formali-e-rollback.md`, `formal/properties.json` (F09, T19, T21, T22),
  `previous-files.json` (hash precedenti dei file .claude modificati, se ne servono), handoff
  `output/formale-distribuzione-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore: `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-distribuzione/01_distribuzione --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/install-distribution.test.cjs tests/kit-extra-assets.test.cjs tests/install-cli.test.cjs tests/formal-tools.test.cjs" --receipt .icm/formale-distribuzione/01_distribuzione install.cjs auto-update.cjs caronte.cjs rollback.cjs formal-setup.cjs update-cli.cjs tools/formal-tools/formal-tools.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`. Documentazione esente da mutator.
Il punto 4 di decisione.md cita anche CONSEGNA.md e la skill sviluppo-icm: non sono outputs di questa fase; se servono,
fermarsi e chiedere.

## Test mirati
`node --test tests/install-distribution.test.cjs tests/kit-extra-assets.test.cjs tests/install-cli.test.cjs tests/formal-tools.test.cjs`

## Criteri
Quelli di decisione.md: installazione ripetuta idempotente; aggiornamento da v1 che preserva hook personalizzati e file
locali con PTC spenta; asset presenti e `formal/` assente nel consumatore; ripristino e ogni rifiuto ROLLBACK_* coperti;
formal-setup senza rete; telemetria che fallisce senza effetto sulla decisione; ENOSPC nel commit della delega senza
permessi residui; canarino assente da audit, telemetria, budget, journal e risultati del planner; scenario A, B, C con C
solo dopo il pass valido di B; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-distribuzione/01_distribuzione --tests tests/install-distribution.test.cjs tests/kit-extra-assets.test.cjs tests/install-cli.test.cjs tests/formal-tools.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
