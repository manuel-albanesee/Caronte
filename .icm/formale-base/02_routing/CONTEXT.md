# 02_routing - baseline di R1, R2a, R2b (delivery) e R3a, R3b (light-path)

Run: `.icm/formale-base/run.json`, base Git `6ed33f2`. Precondizione: check valido di `01_lab`.
Comandi sempre dalla root del repository.

## Obiettivo
Creare `tests/formal-baseline-routing.test.cjs`: un test per difetto, cinque in tutto, ognuno
`knownDefect('<id>', async () => { ... })` che esprime la proprietà CORRETTA e la dichiara
violata con `check(...)` (o `new FormalViolation`) dell'helper. Oggi, con stato `aperto`, i
cinque test passano proprio perché il difetto c'è.

## Scelte confermate
- D4: un solo processo, nessun `child_process`, nessuna attesa. D5: chiamate dirette ai moduli
  (`require(path.join(SRC, '.claude/routing/delivery.cjs'))` ecc.), nessun hook avviato
  (il nome `enforce-worker` non deve comparire nel file).
- Primo argomento di `knownDefect` sempre stringa letterale tra apici singoli (`knownDefect('R1', ...)`),
  come richiede l'estrazione D8 `/knownDefect\('([^']+)'/g`; ogni id una sola volta nel file.
- Fixture `plan`, `auth`, `ev`, `active` di fatti.md righe 39-58 dentro il file di test, su una
  root da `gitRepo(t)`; env espliciti da `cleanEnv(...)`.
- Scenari esatti: decisione.md righe 52-56 (R1, R2a, R2b, R3a, R3b). R1 e R2b usano
  `interleaveRead` sulla lettura di `.git/claude-routing-work/active.json` (match con
  `path.basename` e directory, non con stringhe di separatore).
- R3a: verify della fase finta `{command: process.execPath, args: ['-e', '// quality-receipt.cjs check']}`.
- Le precondizioni (es. R3b: `debt` non null prima della corruzione) si controllano con
  `assert`, non con `check`: se mancano il test deve fallire come errore d'impianto.
- Se un difetto non si riproduce sulla base `6ed33f2`, non adattare la proprietà per farlo
  passare: BLOCCATO con l'id e l'evidenza.
- D10: nessuna ricevuta di qualità (file sotto `tests/`). Vietati `setTimeout`, `Atomics.wait`,
  `sleep`, anche nei commenti.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo). Scrive solo il file di test e l'handoff. Non
modifica gli output di `01_lab` né altri file (D9); se l'helper ha un difetto, BLOCCATO.

## File esatti
Leggere solo:
- `.icm/formale-base/input/decisione.md` righe 31-45 e 50-56.
- `.icm/formale-base/input/fatti.md` righe 13-20, 39-110 (lib.cjs, race.cjs, rest.cjs: R1, R2a,
  R2b) e 168-288 (fixture dei debiti light-path per R3a, R3b).
- `tests/helpers/formal-lab.cjs` (intero, è breve).
- `.claude/routing/delivery.cjs` righe 195-289 (plan, handoff, load, active, authorize),
  456-517 (enforceWorker), 745-760 (review), 843-846 (export).
- `.claude/routing/light-path.cjs` righe 32-40, 132-180 (debtOf, debt, receiptOf, settle), 381-383.
- `.claude/routing/icm.cjs` righe 21-56 e 125-184 (loadRun, check, export).
- `tests/light-path.test.cjs` righe 38-121 e 493-499 (repo, mkDebt, mkRun, transferred, runCheck).
Scrivere:
- `tests/formal-baseline-routing.test.cjs`;
- handoff `.icm/formale-base/02_routing/output/formale-base-001/handoff.md` con log azioni e
  motivi, scenario per id ed esito del test.

## Criteri di accettazione (il verify li controlla)
- handoff presente e non vuoto;
- il file richiede `helpers/formal-lab.cjs`; non contiene `class FormalViolation`,
  `child_process`, `enforce-worker`; c7;
- id estratti con la regex D8: esattamente R1, R2a, R2b, R3a, R3b, una volta ciascuno;
- c2: `node --test --test-reporter=tap tests/formal-baseline-routing.test.cjs` con env ripulito:
  exit 0, `# fail 0`, `# skipped 0`, `# pass` >= 5.

## Casi limite
- R1: la chiamata annidata (azione) avviene dentro la lettura di A; nessun lock bloccante.
- Pulizia di stato Git e directory temporanee in `t.after` (tramite `tempDir`/`gitRepo`).

## Criterio di arresto
Fermarsi quando il verify della fase passa
(`node -e "const s=require('./.icm/formale-base/run.json').stages[1];require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'})"`).
BLOCCATO se un difetto non si riproduce o se serve cambiare l'helper.
