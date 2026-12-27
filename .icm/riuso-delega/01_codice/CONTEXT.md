# 01_codice: metadato RIUSO nel validatore delle deleghe

Fase della catena `riuso-delega-001`, la prima: nessuna dipendenza. Fonte: `input/decisione.md` (decisione di Opus); questo contratto fissa in più il luogo di registrazione.

## Obiettivo

Ogni delega di scrittura (`writeContext` con `write === true`, LAVORO_LEGGERO compreso) dichiara `RIUSO:` in INPUT. Se manca o è malformato la delega è negata con i messaggi esatti R1-R8. Il contenuto non obbliga mai a riusare e l'hook non avvia mai la ricerca. Sono esenti la sola lettura, architetto-icm (CAPABILITY: icm) e i brief che `skipsBrief` salta già.

## Input

- `input/base.txt` (commit base) e `input/decisione.md` (forma, regole, messaggi, funzioni e test T1-T22).
- `.claude/hooks/validate-agent-brief.cjs`: `inputMetadata`, `writeContext`, `validate`, `module.exports`.
- `.claude/routing/delivery.cjs` (solo lettura): `authorize`, `locate`, stato in `<git-dir>/claude-routing-work/<REVIEW_ID>/plan.json`.
- `tools/ptc-local/reuse-search.cjs` (solo lettura): serve solo a decidere il suggerimento, non si carica né si avvia.
- `tests/kit-extra-assets.test.cjs`, `tests/architect-profile.test.cjs`, `tests/web-rule.test.cjs`, `tests/isolation-notice.test.cjs` (solo lettura): eseguiti dal verify, non modificati.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode), prima rosso poi verde. Scrive i file di questa fase e l'handoff `01_codice/output/riuso-delega-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator sul solo hook con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Nuovo: `tests/brief-reuse.test.cjs`.
- Da modificare: `.claude/hooks/validate-agent-brief.cjs` (compreso `denyReason`, ritoccata in questa fase togliendo un ternario annidato).
- Fixture delle deleghe di scrittura con `RIUSO:`, senza togliere controlli (output della fase): `tests/attempts-hook.test.cjs`, `tests/policy.test.cjs`, `tests/routing.test.cjs`.
- Eseguiti ma non modificati (input della fase, non output): `tests/architect-profile.test.cjs`, `tests/web-rule.test.cjs`, `tests/isolation-notice.test.cjs` (copre `denyReason`). Non hanno avuto bisogno di modifiche e restano come sono.
- TESTS (eseguiti dal verify): `tests/brief-reuse.test.cjs`, i tre test di fixture sopra, `tests/kit-extra-assets.test.cjs` e i tre test eseguiti ma non modificati. FLOOR: righe con `assert.` e occorrenze di `test(` non scendono rispetto alla base nei tre test di fixture e in kit-extra-assets.
- Test mirati (RT): `tests/brief-reuse.test.cjs`, `tests/attempts-hook.test.cjs`, `tests/isolation-notice.test.cjs`. `tests/routing.test.cjs` non è tra gli RT perché non gira nelle copie con collegamenti simbolici del mutator; resta tra i TESTS.
- Da non toccare (KEEP): `.claude/routing/delivery.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/telemetry.cjs`, `.claude/routing/icm.cjs`, `tools/ptc-local/reuse-search.cjs`, `package.json`.

## Firme e formati controllati dal verify

Tutte in `validate-agent-brief.cjs`, complessità <= 8, esportate in `module.exports` insieme a quelle di oggi:

- `reuseHint(root)`: ` Cerca prima con: node tools/ptc-local/reuse-search.cjs "<obiettivo>".` se `tools/ptc-local/reuse-search.cjs` esiste nella radice, altrimenti ` Cita un componente del progetto oppure il motivo per cui nessuno va bene.` (spazio iniziale, `<obiettivo>` letterale).
- `parseReuseRef(text) -> {file, symbol|null}`.
- `parseReuse(value) -> {scelta:'nessuno', motivo} | {scelta:'riuso', refs:[{file, symbol}]}`; componenti separati da virgola, spazi attorno ignorati; `nessuno` anche maiuscolo, due punti facoltativi, motivo senza spazi ai bordi.
- `insideRoot(root, file)`: vero se il percorso normalizzato resta sotto la radice (`insideRoot('/r','a/../b.js')` vero); falso per assoluti, `..` iniziale e, su Windows, `C:\` e `\`.
- `checkReuseRef(ref, root, readFile = fs.readFileSync)`: R6, R7, R8 (simbolo come parola intera nel testo, con `escapeRegExp` o un helper equivalente già presente).
- `checkReuse(meta, write, root, readFile = fs.readFileSync)`: `null` se `write` è falso; altrimenti lancia `Error` con il messaggio esatto o restituisce `{scelta:'riuso', componenti:['src/a.js#parseArgs', 'src/a.js']}` (testo dei componenti come scritto) oppure `{scelta:'nessuno', motivo}`.
- `'RIUSO'` tra le chiavi predefinite di `inputMetadata` (R2 `Metadato duplicato: RIUSO` viene da lì; dentro un blocco di codice non conta).
- In `validate`: `checkReuse(meta, write, root)` subito dopo `writeContext` e prima di `checkRouting`; dopo `authorize(...)` riuscita, `recordReuse(root, constraints.REVIEW_ID, riuso)` se `riuso` non è null.

Messaggi esatti (reason `brief_invalid`, come gli altri errori del brief):

- R1 assente o vuoto: `Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>.` seguito da `reuseHint(root)`.
- R3: `RIUSO: nessuno richiede un motivo di almeno 3 parole.`
- R4: `RIUSO non valido: <testo>. Usa <percorso>#<simbolo>, percorsi relativi separati da virgola.` (`<testo>` è il componente rifiutato; percorso senza spazi, `#`, virgole; simbolo `[A-Za-z_$][\w$.]*`).
- R5: `RIUSO accetta al massimo 3 componenti.`
- R6: `RIUSO fuori dal progetto: <file>.`
- R7: `RIUSO indica un file inesistente: <file>.`
- R8: `RIUSO: simbolo <simbolo> non trovato in <file>.`

## Luogo unico di registrazione

- Firma: `recordReuse(root, reviewId, riuso)`, nell'hook.
- Forma: scrive `reuse.json` con `JSON.stringify(riuso)` (cioè `{scelta:'riuso', componenti:[...]}` o `{scelta:'nessuno', motivo}`) in `<git rev-parse --absolute-git-dir>/claude-routing-work/<reviewId>/`, la cartella dello stato accanto a `plan.json`; crea la cartella se manca.
- Errori: ogni errore (radice fuori da Git, cartella non scrivibile, reviewId assente) è ingoiato; la registrazione non nega mai la delega e non cambia l'esito di `validate`.
- Motivo: `authorize` di delivery.cjs riceve `admission` e non conserva campi in più; la cartella del piano è il luogo già usato per la singola delega e non richiede di toccare delivery.cjs né lo schema della telemetria (entrambi in KEEP).

## Test di `tests/brief-reuse.test.cjs`

Radice temporanea con `src/a.js` (`function parseArgs() {}`) e `tools/x.py` (`def load():`): i casi T1-T22 della decisione e `insideRoot('/r','a/../b.js')`. T21: registrazione di T18 con un piano valido in un repository Git temporaneo, `reuse.json` letto e confrontato. T22: un `reuse-search.cjs` finto che creerebbe un marcatore non viene mai avviato. Nessun skip, todo o only; almeno 10 `test(`.

## Il verify controlla

Base e file, file nuovi e modificati (hook e test nuovo), KEEP, FLOOR, riga Dryer, niente skip/todo/only, `node --test` dei TESTS; poi casi propri su `checkReuse`, `parseReuse`, `parseReuseRef`, `insideRoot` e `inputMetadata` per R1 (con entrambi i suggerimenti), R2-R8 e gli ammessi; `recordReuse` in un Git temporaneo e fuori da Git senza eccezioni; l'ordine in `validate`; che l'hook non carichi né avvii `reuse-search.cjs`; infine `quality-receipt.cjs check .icm/riuso-delega/01_codice --tests <RT>`.

skip, todo o only: il verify rifiuta solo le righe nuove; una riga identica (dopo trim) già presente nello stesso file alla base (`input/base.txt`) è ammessa fino al numero di occorrenze della base, come i `t.skip(` preesistenti di `tests/routing.test.cjs`.

## Limiti

- Niente in delivery, policy, telemetry, icm, reuse-search, package.json. Niente documenti (fase 02).
- Il validatore non giudica se il riuso è opportuno, se il worker riusa, se la ricerca è stata fatta, se il motivo è vero o se il simbolo è una definizione.
- Niente `tests/fixtures`, nessun test lento; un test esistente rotto si adatta senza ridurre test o assert.

## Criteri di accettazione

1. Ogni regola R1-R8 dà il messaggio esatto; sola lettura e architetto non sono toccati; `nessuno: <motivo>` di 3 parole è sempre accettato.
2. La scelta è registrata in `reuse.json` dopo authorize, senza mai negare per la registrazione.
3. TESTS verdi, handoff con riga Dryer, ricevuta di qualità valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
