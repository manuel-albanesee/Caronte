# 06_gate - gate formale e job CI formal

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0` (base della ricevuta
di qualità). Precondizione: check valido di 03_strumenti, 04_giudizi e 05_copertura. Comandi dalla root.
Resto: `input/decisione.md` D4-D16 e righe 55-61, 93-94.

## API
- `node formal/gate.cjs [--property F01,F02] [--json <file>] [--strict] [--timeout-tlc 120] [--timeout-z3 60]`.
- Esporta `main(argv, deps) -> Promise<exit>` (deps iniettabili: tools, spawn, write, out, cwd) e
  `plan(props, filter) -> {ids, cases, z3}`: `filter` array di id o null (tutte); `ids` gli id scelti nell'ordine
  dato; `cases` id unici dei casi TLC (regge, mutanti, raggiungibilita) delle proprietà scelte, un caso condiviso
  una volta (D12: FREEZE per F06 e F08); `z3` gli id scelti con `z3: true`. Id ignoto: errore `proprietà ignota: <id>`.
- Ordine in main: argomenti (ignoto o valore mancante: exit 2), properties.json e `validateProperties`
  (exit 2), plan (exit 2 su id ignoto), poi `resolve` di tools/formal-tools (strumento mancante, Java: exit 1 col
  messaggio di check), poi TLC e Z3 in `runPool(defaultLimit(os))`, poi i test citati con
  `node --test --test-reporter=./formal/test-reporter.cjs --test-reporter-destination=<tmp> <file citati>`
  (ambiente senza `NODE_TEST_CONTEXT`, D6), poi `judgeCode` e `propertyStatus`.
- TLC: `spawn('java', tlcArgs(jar, c, metadir))` (java da resolve), cwd `formal/tla`, metadir corta sotto
  `os.tmpdir()` rimossa con `maxRetries`, timeout con `child.kill()` diretto, nessuna shell, `windowsHide`.
- Z3: testo da `queries()`; se `sha256(text) !== expected.json` exit 1 con `testo della query <id> diverso dall'atteso`;
  `spawn(z3, z3Args(sec))` con il testo su stdin; giudizio `judgeZ3`. safety, nonvacuity, boundary = modello;
  mutation = mutanti; casi regge e raggiungibilita = modello, mutante = mutanti (riga 61).
- Exit 0 nessun fatale; 1 fatale, strumento mancante, timeout; 2 uso errato. Stdout e JSON come righe 59-60.

## CI (righe 93-94)
In `.github/workflows/tests.yml` aggiungere dopo il job `test`, che resta identico byte per byte, un job
`formal` (`  formal:`) con matrix os ubuntu-latest e windows-latest, `fail-fast: false`, `timeout-minutes: 30`,
`actions/checkout@v4` con `fetch-depth: 0`, `actions/setup-node@v4` con `node-version: 24`, `actions/setup-java@v4`
`distribution: temurin` `java-version: 21`, `git config` come nel job test, `actions/cache@v4` su
`~/.caronte/formal-tools` con chiave esatta della riga 94, install, check, `node formal/gate.cjs --json formal-report.json`,
`actions/upload-artifact@v4` con `if: always()` e nome `formal-report-${{ matrix.os }}`.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD con strumenti e spawn finti (D13). L'orchestratore produce
`output/quality.json` e `output/review.json` (mutator su gate.cjs con `tests/formal-gate.test.cjs`) ed esegue c9-c11.

## File esatti
Leggere solo: `input/decisione.md` righe 5-21, 55-61, 91, 93-94; gli export di `formal/lib/*.cjs`,
`formal/z3/queries.cjs`, `tools/formal-tools/formal-tools.cjs` (grep `module.exports`); `formal/properties.json`;
`.github/workflows/tests.yml`.
Scrivere: `formal/gate.cjs`, `tests/formal-gate.test.cjs`, `.github/workflows/tests.yml` (solo job formal),
handoff `.icm/formale-gate/06_gate/output/formale-gate-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## Test da scrivere (almeno 15, riga 91)
Tutto ok con strict; mutante non scoperto; timeout TLC; unknown Z3; sha query alterato; strumenti mancanti; Java
assente; test saltato e difetto aperto con e senza `--strict`; F99; `--property F01` solo i suoi casi; FREEZE una
volta; formato JSON; argomento ignoto. Fixture in `os.tmpdir()`, nessun Java o rete reale.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; `plan` come sopra (F01: EXPANDED NONE PROBE_NeverSecondGen SPLIT; 27 casi unici; z3 F03-F07,
  F09-F11 senza F08); CLI con `CARONTE_FORMAL_TOOLS` inesistente: `--property F99` exit 2 con `proprietà ignota: F99`,
  `--sconosciuto` exit 2, senza argomenti exit 1 con `strumento mancante` o `Java`;
- job `test` identico a `git show 3ff33e0:.github/workflows/tests.yml`; job `formal` con le stringhe sopra;
- `node --test --test-reporter=tap tests/formal-gate.test.cjs`: fail 0, skipped 0, pass >= 15;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-gate/06_gate --tests tests/formal-gate.test.cjs`.

## Casi limite
Riga 100: curl.exe, percorsi con `\`, metadir corta, kill della JVM. Un test citato rinominato è «assente»: exit 1.

## Criterio di arresto
Fermarsi quando i test mirati passano (verify:
`node -e "const s=require('./.icm/formale-gate/run.json').stages[5];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
