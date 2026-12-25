# Fase 01 - quality-plan-mode

Run: `.icm/percorso-leggero/run.json`. Base Git della prima consegna: `80d6f0e`, chiusa e pubblicata con il commit `ce2d673`. **Fase riaperta** dalle decisioni sul debito di qualità: base della riapertura `ce2d673` per il codice, `7620f49` (commit della catena, prima della modifica di `quality-receipt.cjs`) per la ricevuta di qualità. Disegno: `input/disegno-consolidato.md`, sezioni 0, 5, 7 («Criterio di diverso»), 8, 9 e 11 (criteri 13, 18, 19, 28, 29, 35, 39-44 lato ricevuta).

## Obiettivo
`quality-receipt.cjs` lavora anche su un piano di delivery (`review --plan <id>`, `check --plan <id>`) e accetta la base simbolica `--base light:<X>` del rimedio via ICM. Le ricevute per piano vanno sotto `<git-dir>/claude-routing-work/<id>/quality/output/`. `ub-quality.cjs` accetta un `--receipt` assoluto. La modalità di fase resta invariata.

La riapertura tocca solo tre zone di `quality-receipt.cjs`: `planTarget` (output e base), `review` (output calcolati sulla base e `baseRef`), `loadReceipt`/`collectReasons` (controllo della base e dei file in modalità piano), più la riga `USO`. In modalità `--plan` si misurano i file di codice del piano che esistono e differiscono dalla base della ricevuta secondo `changedRanges`; `--base light:<X>` in modalità piano usa il ref `refs/caronte/light/<X>`. I criteri 1-10 della prima consegna restano validi salvo il 3 e il 5, riscritti sotto.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato i due file modificabili della riapertura (sotto). `.claude/routing/quality-receipt.cjs` è un file di controllo.
- Coordinatore: legge il diff, applica `quality-receipt.cjs` (primo nell'ordine della sezione 12 del disegno), esegue la procedura di qualità, scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md` sotto questa cartella, lancia `icm.cjs check`.
- Nessun altro file.

## File esatti
Modificabili nella riapertura:
- `.claude/routing/quality-receipt.cjs`
- `tests/quality-receipt.test.cjs`

Output della fase invariati nella riapertura (già consegnati con `ce2d673`, da non modificare, ma ancora output del manifest e quindi presenti nella ricevuta di qualità):
- `tools/ub-quality/ub-quality.cjs`
- `tests/ub-quality.test.cjs`

Sola lettura:
- `input/disegno-consolidato.md`
- `.claude/routing/delivery.cjs`: `loadPlan(root,id)` restituisce `{...spec,id}`; `spec.tests` = `[{file,...}]`; gli ID sono UUID (`idPattern`, riga 10, non esportato)
- `.claude/routing/icm.cjs`
- `tests/ub-quality-metrics.test.cjs`, solo non regressione, da non modificare
- `.claude/routing/delivery.cjs` resta intatto: `tree(root, files)` (righe 54-65) considera già solo i file esistenti

## Criteri di accettazione
1. Con ricevuta di qualità valida, `check --plan <id>` restituisce exit 0 (oggi exit 2).
2. `review --plan <id>` scrive `review.json` sotto `<git-dir>/claude-routing-work/<id>/quality/output/`; la git-dir si ricava con `git rev-parse --git-dir` (regge i worktree). Nient'altro nella cartella del piano.
3. (riscritto) In modalità piano gli output della ricevuta sono i `files` del piano con estensione in `SUPPORTED` che esistono nel worktree e differiscono dalla base della ricevuta: `changedRanges(root, base, rel)` vale `'new'` oppure ha almeno un intervallo. La base è la `baseline` del piano oppure `refs/caronte/light/<X>` con `--base light:<X>`. `planTarget.outputs(base)` riceve la base; `review` la calcola prima degli output e passa `t.outputs(baseCommit)`. Si aggiunge l'helper esportato `differs(root, base, rel, spawn)` che implementa questo criterio (lo usa anche la fase 02). Se nessun file differisce, `review --plan` esce con 1 e «nessun file di codice del piano <id> differisce dalla base <base>: niente da misurare» e non scrive `review.json`. `review.json` registra `baseRef` (`opts.base` oppure `null`).
4. Test di `check --plan` (P11): i test node si ricavano da `spec.tests` del piano; `--tests` è facoltativo e, se presente, deve essere uguale o un sottoinsieme dei test del piano, altrimenti errore con il testo «tests fuori piano» ed exit diverso da 0.
5. (riscritto) `check --plan` fallisce con exit diverso da 0 e messaggio specifico se: il piano non esiste; `quality.json` manca; un test non compare nel testCommand; c'è un mutante sopravvissuto o una funzione con CRAP >= 10; `baseCommit` di `review.json` non corrisponde alla base ammessa («baseCommit di review.json non corrisponde alla base ammessa (<baseRef|baseline del piano>)»); un file di `review.json` non differisce più dalla base («<file> in review.json non differisce più dalla base: rigenera review»); un file che oggi differisce manca dalla ricevuta («<file> assente da review.json», eventualmente insieme a «assente da quality.json»). In modalità piano la regola «nessuna riga cambiata in <file>» non scatta più, sostituita dall'esclusione dei file che non differiscono; in modalità fase resta invariata.
6. Solo modalità fase: `review <dir> --base light:<X>` (P3): valida X con lo stesso pattern UUID di delivery prima di usarlo in percorsi o ref; legge `<git-dir>/claude-routing-work/<X>/transferred.json` e usa il suo `baseCommit`. Errori espliciti, exit diverso da 0: X non valido («ID non valido»); `transferred.json` mancante («transferred.json mancante per <X>»); `baseCommit` assente o non risolvibile.
7. Se la fase passata a `review` è nota al comando (cartella dentro un manifest), si controlla che `manifest` e `stage` di `transferred.json` corrispondano; altrimenti il controllo non si fa e il limite si scrive nell'handoff.
8. `ub-quality.cjs`, righe 368 e 379 (base 80d6f0e): `path.resolve` al posto di `path.join` per `--receipt`. Un percorso assoluto non si concatena alla root; uno relativo resta relativo alla root.
9. Modalità di fase (`review <dir>`, `check <dir> --tests ...`) invariata; i test esistenti passano senza cambiare le asserzioni.
10. Non regressione: `withMetricsDir` (riga 460 circa) intatto; `tests/ub-quality-metrics.test.cjs` passa.

Criteri della riapertura (numerazione del disegno tra parentesi):
11. (28) In un repository temporaneo X cambia un file e si crea il ref `refs/caronte/light/<X>` sulla baseline di X; Y, con baseline successiva al cambio, dichiara quel file senza toccarlo. `review --plan <Y> --base light:<X>` seguito da `check --plan <Y>` dà intervalli non vuoti su quel file, che compare in `quality.json` e quindi è misurato con CRAP e mutanti sopravvissuti.
12. (29) `review --plan` con un `--base` che non corrisponde a `/^light:([A-Za-z0-9._-]+)$/` (incluso `light:../x` e un commit qualunque): exit 2 con «--base non ammesso con --plan». Con `light:<X>` e X non UUID: «ID non valido: <X>» (exit 1), controllato con `validId` prima di comporre il ref. Con `light:<X>` valido e ref assente: exit 2 con «ref light:<X> assente: concedi il rimedio dal gate», ottenuto convertendo l'errore di `revParse` in `UsageError`. La riga `USO` mostra `[--base light:<id>]` nella forma `--plan`.
13. (35) Piano con un file di codice eliminato e uno modificato: `review --plan` e `check --plan` non lanciano errori e misurano solo il file rimasto.
14. (39) Il piano dichiara `a.js` e `b.js` e il worktree cambia solo `a.js`: `review --plan` elenca solo `a.js` e `check --plan` riesce (exit 0) con una ricevuta di qualità su `a.js`.
15. (40) Dopo il caso 14, `b.js` viene modificato: `check --plan` rifiuta e l'uscita contiene «b.js assente da review.json».
16. (41) Nessun file di codice del piano differisce dalla base: `review --plan` esce con 1 e «niente da misurare»; `review.json` non viene scritto.
17. (42) Piano con almeno due file che differiscono: dopo la review uno dei due viene riportato al contenuto della base; `check --plan` rifiuta con «<file> in review.json non differisce più dalla base: rigenera review».
18. (43) `baseCommit` di `review.json` alterato a mano: `check --plan` rifiuta con «non corrisponde alla base ammessa».
19. (44) Un file con soli cambi di fine riga (CRLF contro LF) rispetto alla base non è un output della ricevuta; se è l'unico cambiamento, `review --plan` esce con «niente da misurare».
20. Compatibilità e limiti: una `review.json` senza `baseRef` (formato precedente) si confronta con la baseline del piano; il controllo di `baseCommit` si fa solo in modalità piano; se il ref `refs/caronte/light/<X>` manca durante `check --plan`, la ricevuta è rifiutata con exit 1 (non 2). `transferred.json` non serve in modalità piano.

## Casi negativi obbligatori nei test
- `check --plan` con piano inesistente; senza `quality.json`; con `--tests` fuori dal piano («tests fuori piano»);
- `review --base light:<X>` con X non UUID (incluso `../x`) e con `transferred.json` assente;
- caso positivo con fixture di `transferred.json`: in un repository temporaneo X modifica un file, si committa, `review --base light:<X>` produce `ranges` non vuoti;
- `review --plan` con `--base` non ammesso (commit qualunque, `light:../x`), con X non UUID, con ref light assente; `check --plan` con ref light rimosso dopo la review (exit 1);
- i casi dei criteri 13-19, ciascuno con almeno un'asserzione sul messaggio;
- `--receipt` relativo, che resta sotto la root.

## Regole dei test
- Fixture in `fs.mkdtempSync(path.join(os.tmpdir(), ...))`; copie con `fs.cpSync(src, dst, {recursive:true, dereference:true})`.
- Le fixture di `transferred.json` e del ref `refs/caronte/light/<X>` (con `git update-ref` nel repository temporaneo) le scrive il test: la creazione reale spetta alla fase 02.
- I test esistenti che si basavano su «non ha righe cambiate» in modalità piano si aggiornano al nuovo comportamento (criteri 3, 5, 16); quelli della modalità fase non cambiano asserzioni.
- Nessuna lettura di file reali via runner PTC. I test passano con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root con symlink.
- Il worker esegue solo: `node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`

## Procedura di qualità (orchestratore, dopo la revisione del diff)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/01_quality-plan-mode --base 7620f49` (la base è il commit della catena, così entrambi gli output di codice della fase hanno righe cambiate e restano misurati; con la base `HEAD` la regola di fase «nessuna riga cambiata» rifiuterebbe `ub-quality.cjs`, che la riapertura non tocca)
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/01_quality-plan-mode --test-command "node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" .claude/routing/quality-receipt.cjs tools/ub-quality/ub-quality.cjs
   ```
   La procedura `--run` resta su entrambi i file di codice perché la ricevuta di fase richiede tutti gli output di codice in `quality.json`.
4. Mutante sopravvissuto nel codice toccato o CRAP >= 10: il lavoro torna al worker. Un mutante equivalente si motiva nell'handoff.
5. Handoff, poi `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 01_quality-plan-mode`.

## Esclusioni
- `install()`, `testCommand()`, `snapshotAt()`; `plan`, `authorize`, `review` di `delivery.cjs`;
- creazione di `transferred.json` e del ref `refs/caronte/light/<X>` (fase 02: la 01 li legge soltanto); debito, void e gate del percorso leggero (fase 02);
- nella riapertura: `tools/ub-quality/ub-quality.cjs` e `tests/ub-quality.test.cjs`; `policy.cjs` e hook (fase 03); banco (fase 04); `previous-files.json` (fase 05);
- gli altri run e `CLAUDE.md`.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: sezioni Aggiunto, Modificato, Corretto, Motivi; la riapertura si aggiunge in coda con data e criteri 11-20, senza cancellare la cronologia; comandi eseguiti con esito; mutanti equivalenti motivati; limite del criterio 7 se applicato; voci da verificare.

## Criterio di arresto
Fermati quando i tre test mirati passano, la ricevuta di qualità è valida e il verify del manifest passa.
