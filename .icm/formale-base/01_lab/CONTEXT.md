# 01_lab - registro dei difetti noti e helper di xfail stretto

Run: `.icm/formale-base/run.json`, base Git `6ed33f2`. Precondizione: nessuna (prima fase).
Comandi sempre dalla root del repository.

## Obiettivo
Creare i primi tre dei cinque file nuovi di P00 (PR 1, D1-D3, D6, D7 di
[decisione.md](../input/decisione.md)):
- `tests/fixtures/formal/findings.json`: registro dei 12 difetti, tutti `aperto`;
- `tests/helpers/formal-lab.cjs`: helper con l'API di decisione.md righe 31-45;
- `tests/formal-lab.test.cjs`: autotest dell'helper (decisione.md riga 64, criterio c5).

## Scelte confermate
- Registro (decisione.md righe 47-48, D7 riga 12), forma esatta:
  `{"version":1,"base":"6ed33f2","findings":[...]}`. Ogni voce ha esattamente i campi
  `id, proprieta, casi, stato, file, fase, titolo` (niente `pr`, niente altro campo).
  Tipi: `proprieta` stringa (`"F01"`), `casi` array di stringhe (`["T03"]`), `file` array di
  percorsi completi dalla root senza numeri di riga, `titolo` stringa di almeno 10 caratteri
  presa dalla tabella di fatti.md righe 13-27.

  | id | proprieta | casi | fase | file |
  |---|---|---|---|---|
  | R1, R2a, R2b | F01, F02, F02 | T03, T05, T05 | P03 | `.claude/routing/delivery.cjs` |
  | R3a, R3b | F11, F11 | T23, T24 | P06b | `.claude/routing/light-path.cjs` |
  | R4 | F04 | T30 | P05 | `tools/ptc-local/ptc-local.cjs` |
  | R5 | F05 | T13 | P06 | `.claude/routing/icm.cjs` |
  | R6a | F07 | T17 | P07 | `.claude/hooks/coordinator-budget.cjs` |
  | R6b | F07 | T02 | P07 | `.claude/hooks/coordinator-budget.cjs`, `.claude/routing/policy.cjs` |
  | R7a, R7b, R7c | F10, F10, F10 | T27, T28, T27 | P06b | `.claude/routing/autopilot.cjs` |

- Helper: tutte le funzioni dell'API sono esportate con quei nomi, più `SRC` (stringa, root
  del repository, cioè `path.resolve(__dirname, '..', '..')`).
  - D6: al `require` toglie da `process.env` ogni chiave `CARONTE_*`, `CLAUDE_*` e
    `NODE_OPTIONS`. `cleanEnv(extra)` ricalcola il filtro sul `process.env` corrente (anche
    chiavi aggiunte dopo il caricamento) e poi applica `extra`.
  - `findings(file)`: senza argomento legge `tests/fixtures/formal/findings.json`; lancia
    (Error qualsiasi) su id doppio o `stato` fuori da `aperto|corretto`.
  - `knownDefect(id, property, {registry})`: `registry` è un percorso di file passato a
    `findings`; `property` è async e viene attesa. Stato `aperto`: passa solo se la proprietà
    lancia `FormalViolation` con `.finding === id`; ritorno normale -> Error con
    «risulta corretto: aggiorna stato in findings.json»; FormalViolation di altro id o altro
    errore (es. TypeError) -> rilanciato tale e quale. Stato `corretto`: ogni eccezione viene
    rilanciata. Id assente dal registro -> Error.
  - `check(finding, cond, message)`: se `!cond` lancia `new FormalViolation(finding, message)`.
  - `interleaveRead(match, action, body)` è sincrona: sostituisce `fs.readFileSync`, alla
    PRIMA chiamata il cui path soddisfa `match(path)` esegue la lettura reale, poi `action()`,
    poi restituisce il contenuto letto; le chiamate successive non la rieseguono. Ripristina
    l'originale in `finally`; ritorna `{result, hits}`; se `hits === 0` lancia
    `Error('interleaving non raggiunto')` (non FormalViolation, D3).
  - `gitRepo(t, files)`: `tempDir` + `git init`, identità locale (`user.name`, `user.email`
    con `git config` nel repo), env di git con `GIT_CONFIG_GLOBAL=os.devNull` e
    `GIT_CONFIG_NOSYSTEM=1`, commit iniziale; ritorna la root (realpath).
  - `tempDir(t)`: `fs.mkdtempSync` + `fs.realpathSync`, rimozione in `t.after`.
  - `trySymlink(t, target, link)`: `true` se il link è creato; su EPERM/EACCES chiama
    `t.skip(motivo)` e ritorna `false`; altri errori rilanciati.
- Ogni voce degli autotest di decisione.md riga 64 è un `test(...)` distinto (almeno 12 test),
  nessuno saltato. Gli autotest usano un registro temporaneo (via `tempDir`) con voci
  `aperto` e `corretto`, non quello reale.
- Vietate le parole `setTimeout`, `Atomics.wait`, `sleep` nei file nuovi, anche nei commenti (c7).
- D10: crapper, dryer e mutator non si applicano (output sotto `tests/`, esclusi da
  `TEST_PATTERN` di `.claude/routing/quality-receipt.cjs:12`). Nessuna ricevuta di qualità.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), test-first sull'helper. Scrive solo i tre file
sopra e l'handoff. L'orchestratore esegue il check. Nessun file esistente si modifica (D9).

## File esatti
Leggere solo:
- `.icm/formale-base/input/decisione.md` righe 1-48 e 64-79.
- `.icm/formale-base/input/fatti.md` righe 13-36 (tabella e vincoli tecnici).
- `tests/isolation-notice.test.cjs` righe 1-30 (stile e `cleanEnv` a riga 19).
Scrivere:
- `tests/fixtures/formal/findings.json`, `tests/helpers/formal-lab.cjs`, `tests/formal-lab.test.cjs`;
- handoff `output/formale-base-001/handoff.md` in questa cartella
  (`.icm/formale-base/01_lab/output/formale-base-001/handoff.md`), con log azioni e motivi
  ed esito del test. Nessuna riga `Dryer:` richiesta (D10).

## Criteri di accettazione (il verify li controlla)
- handoff presente e non vuoto;
- c4: registro esattamente come nella tabella sopra; ogni percorso di `file` esiste;
- c7 sui tre file;
- D6: dopo il `require` dell'helper nessuna chiave `CARONTE_*`, `CLAUDE_*`, `NODE_OPTIONS`;
  `cleanEnv({X:'1'})` mantiene `X` e filtra le chiavi aggiunte dopo il caricamento;
- export presenti; `SRC` contiene `.claude/routing/delivery.cjs`; `findings()` dà 12 voci;
- c5 ricontrollato dal verify con un registro proprio (X1 aperto, X2 corretto): i sette casi
  di knownDefect, TypeError rilanciato come TypeError, `check`, `interleaveRead` con corpo che
  legge due volte lo stesso file e azione che lo riscrive (risultato `['p','q']`, `hits` 1),
  errore «interleaving non raggiunto», ripristino di `fs.readFileSync` dopo eccezione,
  registro con id doppio o stato ignoto rifiutato;
- il file di autotest contiene le stringhe `risulta corretto`, `interleaving non raggiunto`,
  `FormalViolation`, `TypeError`;
- c1: `node --test --test-reporter=tap tests/formal-lab.test.cjs` con env ripulito: exit 0,
  `# fail 0`, `# skipped 0`, `# pass` >= 12.

## Casi limite
- Windows: confronti di percorso con `path.resolve`/`path.basename`; root temporanee da realpath.
- `interleaveRead` non deve rompere le letture di moduli fatte da `require` (usa la funzione
  originale per la lettura reale).

## Criterio di arresto
Fermarsi quando il verify del manifest passa (eseguibile in sola lettura con
`node -e "const s=require('./.icm/formale-base/run.json').stages[0];require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'})"`).
Se un requisito è in conflitto con decisione.md, restituire BLOCCATO con il punto esatto.
