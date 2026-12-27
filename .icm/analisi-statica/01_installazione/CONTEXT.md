# 01_installazione — strumento ESLint fissato e verificato fuori dal repository

Run `analisi-statica-001`, base in `../input/base.txt` (finché contiene `DA_REGISTRARE` il verify fallisce con un messaggio esplicito). Precondizione: nessuna. Decisione: `../input/decisione.md`, punti 1, 2 e 10 (fase 1), casi A1-A4 del punto 9. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Fissare ESLint con sonarjs e il parser TypeScript in un `package.json` con lockfile, installabile con `npm ci` in una cartella dell'utente fuori dal repository. `lint-tools.cjs` installa in modo atomico e verifica le versioni.

## Input
- `../input/base.txt`, `../input/decisione.md`
- dalla root, in sola lettura: `tools/formal-tools/formal-tools.cjs` (stessa struttura di `toolsRoot`, `.part` e rinomina; `renameRetry` è esportata, riga 124), `tests/formal-tools.test.cjs`

## Chi scrive cosa
- Il worker scrive il codice, il test e l'handoff `output/analisi-statica-001/handoff.md`, con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta (`quality-receipt.cjs check .icm/analisi-statica/01_installazione --tests tests/lint-tools.test.cjs`), lancia crapper e mutator ed esegue `check`.

## File esatti (dalla root)
- `tools/static-analysis/eslint/package.json` (nuovo): `private: true`, e `dependencies` con versioni esatte, senza `^` né `~`: `@typescript-eslint/parser` 8.77.0, `eslint` 10.17.0, `eslint-plugin-sonarjs` 4.2.3, `typescript` 6.0.3.
- `tools/static-analysis/eslint/package-lock.json` (nuovo): generato da npm, `lockfileVersion` 3, `integrity` su ogni voce (escluse `inBundle` e `link`).
- `tools/static-analysis/lint-tools.cjs` (nuovo).
- `tests/lint-tools.test.cjs` (nuovo).

## Firme di `lint-tools.cjs`
- `PINNED`: oggetto uguale a `dependencies` del `package.json`.
- `toolsRoot(env, home)` restituisce `env.CARONTE_LINT_TOOLS` se presente, altrimenti `path.join(home, '.caronte', 'lint-tools')`.
- Cartella: `path.join(toolsRoot, 'eslint-' + sha256(byte grezzi del lockfile).slice(0, 8))`.
- `install({ env, home, run })` è sincrona. `run(command, args, { cwd, env, shell })` ha la forma di spawnSync e restituisce `{ status, error? }`. Il default usa npm da `npm_execpath` (oppure `npm`), con shell su Windows.
  - Copia i due file in `.<uuid>.part/`, dentro la cartella radice.
  - Lancia `npm ci --ignore-scripts --no-audit --no-fund` con `cwd` uguale alla cartella `.part`.
  - Verifica le versioni leggendo `node_modules/<pacchetto>/package.json`.
  - Scrive `manifest.json` `{ version: 1, lockSha256, packages }`, poi rinomina.
  - Restituisce `{ dir, lockSha256 }`, con l'hash esadecimale completo.
  - In caso di errore lancia un Error con il messaggio npm del punto 2 e rimuove sempre la cartella `.part`.
- `check({ env, home })` restituisce `{ ok, dir, errors }`. Legge `manifest.json` e i `package.json` installati e li confronta con `PINNED`.
- `cli(argv, io, opts)` restituisce il codice di uscita: 0 se l'esito è ok, 1 per strumento mancante o alterato (messaggio su stderr), 2 per un uso errato (`uso: lint-tools.cjs install|check [--json]`). Si avvia solo con `require.main === module`.
- I messaggi sono quelli esatti del punto 2 (`analizzatore mancante: eslint; esegui ...`, `analizzatore alterato: eslint (atteso <p>@<v>, trovato <v>); esegui ...`, `npm non disponibile o installazione fallita (<codice>): esegui ...`).

## Casi
- A1: `check` senza manifest dà `ok: false`, il `dir` atteso e il messaggio di strumento mancante.
- A2: con una versione diversa nel manifest o in `node_modules`, il messaggio è di strumento alterato con atteso e trovato.
- A3: se `run` restituisce lo status 7, viene lanciato un errore con `(7)` e non resta nessuna cartella `.part`.
- A4: un `run` finto che scrive le versioni sotto `cwd` produce un install riuscito. Il manifest ha `version: 1`, lo sha e `packages = PINNED`, e poi `check` dà ok.
- CLI: senza argomenti esce con 2; `check` con una `CARONTE_LINT_TOOLS` vuota esce con 1.

## Limiti
- I test non usano la rete né il vero npm: `run` è iniettato e le cartelle temporanee vengono tolte.
- Non sono ammessi `skip`, `todo` né `only`, salvo uno `skip` con una condizione su lint o eslint nella stessa riga.
- Non toccare `formal-tools.cjs`, `install.cjs`, `ub-quality.cjs`, `tests/ub-quality.test.cjs`, `package.json` della root, `.gitignore`, `previous-files.json` né i file di routing. `ub-quality.cjs`, `tests/ub-quality.test.cjs`, `.gitignore` e `previous-files.json` sono output della fase 04: il verify di questa fase non li confronta con la base, li controlla il verify della fase 04.

## Criteri di accettazione
- `node --test tests/lint-tools.test.cjs` è verde.
- Il verify della fase passa: lockfile e `PINNED` coerenti, A1-A4 e CLI riprodotti dal verify con un `run` finto.
- L'handoff contiene la riga Dryer. La ricevuta è valida con `tests/lint-tools.test.cjs`.

## Criterio di arresto
Fermati quando il verify passa. Se non riesci a generare il lockfile (manca la rete), restituisci BLOCCATO con l'errore npm.
