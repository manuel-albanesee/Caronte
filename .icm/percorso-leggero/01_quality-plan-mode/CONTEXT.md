# Fase 01 - quality-plan-mode

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e`. Disegno: `input/disegno-consolidato.md`, sezioni 0, 8, 9 e 11 (criteri 13, 18, 19).

## Obiettivo
`quality-receipt.cjs` lavora anche su un piano di delivery (`review --plan <id>`, `check --plan <id>`) e accetta la base simbolica `--base light:<X>` del rimedio via ICM. Le ricevute per piano vanno sotto `<git-dir>/claude-routing-work/<id>/quality/output/`. `ub-quality.cjs` accetta un `--receipt` assoluto. La modalità di fase resta invariata.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato i quattro file modificabili sotto. `.claude/routing/quality-receipt.cjs` è un file di controllo.
- Coordinatore: legge il diff, applica `quality-receipt.cjs` (primo nell'ordine della sezione 12 del disegno), esegue la procedura di qualità, scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md` sotto questa cartella, lancia `icm.cjs check`.
- Nessun altro file.

## File esatti
Modificabili:
- `.claude/routing/quality-receipt.cjs`
- `tools/ub-quality/ub-quality.cjs`
- `tests/quality-receipt.test.cjs`
- `tests/ub-quality.test.cjs`

Sola lettura:
- `input/disegno-consolidato.md`
- `.claude/routing/delivery.cjs`: `loadPlan(root,id)` restituisce `{...spec,id}`; `spec.tests` = `[{file,...}]`; gli ID sono UUID (`idPattern`, riga 10, non esportato)
- `.claude/routing/icm.cjs`
- `tests/ub-quality-metrics.test.cjs`, solo non regressione, da non modificare

## Criteri di accettazione
1. Con ricevuta di qualità valida, `check --plan <id>` restituisce exit 0 (oggi exit 2).
2. `review --plan <id>` scrive `review.json` sotto `<git-dir>/claude-routing-work/<id>/quality/output/`; la git-dir si ricava con `git rev-parse --git-dir` (regge i worktree). Nient'altro nella cartella del piano.
3. In modalità piano, `codeOutputs` = `files` del piano con estensione in `SUPPORTED` e righe cambiate rispetto alla `baseline` del piano.
4. Test di `check --plan` (P11): i test node si ricavano da `spec.tests` del piano; `--tests` è facoltativo e, se presente, deve essere uguale o un sottoinsieme dei test del piano, altrimenti errore con il testo «tests fuori piano» ed exit diverso da 0.
5. `check --plan` fallisce con exit diverso da 0 e messaggio specifico se: il piano non esiste; `quality.json` manca; un file di codice del piano non ha righe cambiate; un test non compare nel testCommand; c'è un mutante sopravvissuto o una funzione con CRAP >= 10.
6. `review <dir> --base light:<X>` (P3): valida X con lo stesso pattern UUID di delivery prima di usarlo in percorsi o ref; legge `<git-dir>/claude-routing-work/<X>/transferred.json` e usa il suo `baseCommit`. Errori espliciti, exit diverso da 0: X non valido («ID non valido»); `transferred.json` mancante («transferred.json mancante per <X>»); `baseCommit` assente o non risolvibile.
7. Se la fase passata a `review` è nota al comando (cartella dentro un manifest), si controlla che `manifest` e `stage` di `transferred.json` corrispondano; altrimenti il controllo non si fa e il limite si scrive nell'handoff.
8. `ub-quality.cjs`, righe 368 e 379 (base 80d6f0e): `path.resolve` al posto di `path.join` per `--receipt`. Un percorso assoluto non si concatena alla root; uno relativo resta relativo alla root.
9. Modalità di fase (`review <dir>`, `check <dir> --tests ...`) invariata; i test esistenti passano senza cambiare le asserzioni.
10. Non regressione: `withMetricsDir` (riga 460 circa) intatto; `tests/ub-quality-metrics.test.cjs` passa.

## Casi negativi obbligatori nei test
- `check --plan` con piano inesistente; senza `quality.json`; con `--tests` fuori dal piano («tests fuori piano»);
- `review --base light:<X>` con X non UUID (incluso `../x`) e con `transferred.json` assente;
- caso positivo con fixture di `transferred.json`: in un repository temporaneo X modifica un file, si committa, `review --base light:<X>` produce `ranges` non vuoti;
- `--receipt` relativo, che resta sotto la root.

## Regole dei test
- Fixture in `fs.mkdtempSync(path.join(os.tmpdir(), ...))`; copie con `fs.cpSync(src, dst, {recursive:true, dereference:true})`.
- La fixture di `transferred.json` la scrive il test: la creazione reale spetta alla fase 02.
- Nessuna lettura di file reali via runner PTC. I test passano con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root con symlink.
- Il worker esegue solo: `node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`

## Procedura di qualità (orchestratore, dopo la revisione del diff)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/01_quality-plan-mode`
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/01_quality-plan-mode --test-command "node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" .claude/routing/quality-receipt.cjs tools/ub-quality/ub-quality.cjs
   ```
4. Mutante sopravvissuto nel codice toccato o CRAP >= 10: il lavoro torna al worker. Un mutante equivalente si motiva nell'handoff.
5. Handoff, poi `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 01_quality-plan-mode`.

## Esclusioni
- `install()`, `testCommand()`, `snapshotAt()`; `plan`, `authorize`, `review` di `delivery.cjs`;
- creazione di `transferred.json` e del ref (fase 02); `policy.cjs` e hook (fase 03); banco (fase 04); `previous-files.json` (fase 05);
- gli altri run e `CLAUDE.md`.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: sezioni Aggiunto, Modificato, Corretto, Motivi; comandi eseguiti con esito; mutanti equivalenti motivati; limite del criterio 7 se applicato; voci da verificare.

## Criterio di arresto
Fermati quando i tre test mirati passano, la ricevuta di qualità è valida e il verify del manifest passa.
