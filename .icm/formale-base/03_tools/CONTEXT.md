# 03_tools - baseline di R4, R5, R6a, R6b, R7a, R7b, R7c e coerenza D8

Run: `.icm/formale-base/run.json`, base Git `6ed33f2`. Precondizione: check validi di `01_lab`
e `02_routing`. Comandi sempre dalla root del repository.

## Obiettivo
Creare `tests/formal-baseline-tools.test.cjs` con sette test `knownDefect('<id>', ...)` (R4,
R5, R6a, R6b, R7a, R7b, R7c) e un test di coerenza D8, poi verificare insieme i tre file di
test della PR (c3, c6, c7, c8).

## Scelte confermate
- Stesse regole di `02_routing`: proprietà CORRETTA espressa con `check`, id letterale tra
  apici singoli una volta sola, precondizioni con `assert`, D4 (un processo, nessun
  `child_process`), D5 (moduli chiamati direttamente), env espliciti con `cleanEnv(...)`.
- Scenari esatti: decisione.md righe 57-63.
  - R4: come r4.cjs/rest.cjs (fatti.md righe 70-118) con `createSession`/`dispatch` di
    `tools/ptc-local/ptc-mcp-server.cjs` e `file_stats`; il link si prova con `trySymlink`
    PRIMA di chiamare `knownDefect` (decisione.md riga 45): se ritorna false il test esce.
    Store e cache puliti in `finally`.
  - R5: run ICM temporaneo con una fase e `check` riuscito, poi modifica di
    `.claude/routing/policy.json` nella root temporanea: `valid(...).ok === false` è la proprietà.
  - R6a, R6b: `run(event, env)` di `.claude/hooks/coordinator-budget.cjs` e `policy.newTurn`
    su root temporanea; `calls.jsonl` con `at` uguale; `policy.json` = `x` con env strict.
  - R7a, R7b, R7c: fixture autopilota di fatti.md righe 121-167, ora fissa
    `Date.parse('2026-12-26T12:00:00Z')`; R7b usa `interleaveRead` sulla lettura del transcript.
- Test D8 (senza knownDefect): legge `fs.readdirSync(path.join(SRC,'tests'))`, filtra
  `/^formal-baseline-.*\.test\.cjs$/`, estrae gli id con `/knownDefect\('([^']+)'/g` e li
  confronta con `findings()`: stesso insieme, ogni id una volta.
- Nessuna root temporanea deve stare dentro il repository; nessun file del repository viene
  scritto dai test (c6 lo rileva anche per i file non tracciati).
- D10: nessuna ricevuta di qualità. Vietati `setTimeout`, `Atomics.wait`, `sleep`.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo). Scrive solo il file di test e l'handoff. Non
modifica gli output delle fasi precedenti né altri file (D9, c6, c8); se servirebbe, BLOCCATO.

## File esatti
Leggere solo:
- `.icm/formale-base/input/decisione.md` righe 13, 31-45, 57-63, 66-79.
- `.icm/formale-base/input/fatti.md` righe 21-36, 70-167.
- `tests/helpers/formal-lab.cjs` (intero) e `tests/formal-baseline-routing.test.cjs` righe 1-40
  (stile e fixture già scelte).
- `tools/ptc-local/ptc-mcp-server.cjs` righe 28-60, 141-200, 255; `tools/ptc-local/ptc-local.cjs`
  righe 805-840 (fingerprintOf).
- `.claude/routing/icm.cjs` righe 21-88 (loadRun, inputSnapshot 50-56, valid) e 143-184.
- `.claude/hooks/coordinator-budget.cjs` (intero, 33 righe).
- `.claude/routing/policy.cjs` righe 59-70, 159-170, 397-423, 472-500, 652-656.
- `.claude/routing/autopilot.cjs` righe 171-240, 304-345, 463-501.
- `.claude/routing/policy.json` e `package.json` solo come riferimento (non modificarli).
Scrivere:
- `tests/formal-baseline-tools.test.cjs`;
- handoff `.icm/formale-base/03_tools/output/formale-base-001/handoff.md` con log azioni e
  motivi, scenario per id ed esito dei comandi c3.

## Criteri di accettazione (il verify li controlla)
- handoff presente e non vuoto; i cinque file della PR esistono; c7 su tutti e cinque;
- il file richiede `helpers/formal-lab.cjs`, non contiene `class FormalViolation` né
  `child_process`, contiene `formal-baseline-` e `findings` (test D8);
- id nel file: esattamente R4, R5, R6a, R6b, R7a, R7b, R7c; D8 su tutti i file
  `tests/formal-baseline-*.test.cjs` rispetto al registro;
- c6/D9: in `git diff --name-status --no-renames 6ed33f2` e in
  `git ls-files --others --exclude-standard` compaiono solo `.icm/...` e i cinque file, questi
  ultimi solo come nuovi;
- c8: `git diff --quiet 6ed33f2 -- package.json` esce con 0;
- c3: `node --test --test-reporter=tap tests/formal-lab.test.cjs tests/formal-baseline-routing.test.cjs tests/formal-baseline-tools.test.cjs`
  due volte, con env ripulito e con `CARONTE_DELEGATION=strict CLAUDE_PROJECT_DIR=/x NODE_OPTIONS=--no-warnings`:
  exit 0, `# fail 0`, `# skipped` <= 1 (solo R4 su sistemi senza link), `# pass` >= 24.

## Casi limite
- Windows: EPERM sui link salta R4 con motivo; confronti di percorso con `path.resolve`.
- Orari fissi per l'autopilota; nessuna dipendenza dalla rete.

## Criterio di arresto
Fermarsi quando il verify della fase passa
(`node -e "const s=require('./.icm/formale-base/run.json').stages[2];require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'})"`).
BLOCCATO se un difetto non si riproduce o se serve modificare un file fuori perimetro.
