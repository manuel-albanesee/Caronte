# 01_modulo - modulo attempts.cjs che ferma la terza correzione dopo due fallite

Run: `.icm/stop-correzioni/run.json`, base Git `553e31a`, branch `claude/project-thread-pmjyhj`.
Precondizione: nessuna (prima fase).

## Obiettivo
Implementare `.claude/routing/attempts.cjs` come descritto in [decisione.md](../input/decisione.md),
sezioni «Regola», «API di `.claude/routing/attempts.cjs`» e «Messaggi esatti», con i test
`tests/attempts.test.cjs` (casi 1-18 della sezione «Test `tests/attempts.test.cjs`»). In questa
fase il modulo non è ancora chiamato da nessun hook.

## Scelte confermate
- La regola si calcola solo da `plan.json`, `review.json` e dal mtime di `review.json` in
  `<git-dir>/claude-routing-work/<uuid>/`. Nessuno stato nuovo, nessuna configurazione e nessuna
  scrittura su disco da parte del modulo.
- Export: le costanti `WINDOW` (40), `MIN_REASON` (20) e `ID` (RegExp UUID) e le funzioni
  `testKey`, `codeFiles`, `realFailure`, `stateDir`, `readReviewed`, `chains`, `blocking`,
  `parsePremise`, `probeError` e `guard(root, plan, premiseText, deps = {})` con le firme di
  decisione.md. `deps.dir` sostituisce `stateDir(root)` e `deps.platform` sostituisce
  `process.platform`.
- Il piano corrente (`plan.id`) è escluso dalla storia.
- Messaggi: i testi Blocco, Sintassi, Incerta e Prova di decisione.md, carattere per carattere
  (apostrofi dritti). `parsePremise` lancia il messaggio Sintassi. I motivi di `probeError` sono i
  cinque di decisione.md, nell'ordine indicato.
- `stateDir` usa `git rev-parse --absolute-git-dir` con timeout 20000 e `windowsHide`, e restituisce
  `null` se Git fallisce. Ripete in piccolo `delivery.locate`, che non è esportato e non si
  modifica: la duplicazione va motivata nella riga `Dryer:` dell'handoff.

## Chi scrive cosa
- Worker ecc-tdd-guide (Sonnet, effort medium), TDD: prima `tests/attempts.test.cjs` rosso,
  poi il modulo. Esegue solo il test mirato del piano.
- Orchestratore: baseline e piano (`delivery.cjs plan`, con REVIEW_ID e test mirato
  `node --test tests/attempts.test.cjs`). Se `delivery.cjs` rifiuta `.claude/routing/attempts.cjs`
  perché è un file di controllo riservato all'orchestratore (regola `relativeFile`), il piano del
  worker contiene solo il test e il worker restituisce il contenuto del modulo nell'handoff. In quel
  caso l'orchestratore lo applica com'è e lo registra nella review. Poi esegue la review con
  `quality-receipt.cjs review .icm/stop-correzioni/01_modulo --base 553e31a`, crapper e mutator
  con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e test command
  `node --test tests/attempts.test.cjs`, scrive l'handoff e lancia il check.

## File esatti
- `.claude/routing/attempts.cjs` (nuovo).
- `tests/attempts.test.cjs` (nuovo). Le fixture stanno in `mkdtempSync`, con `plan.json` e
  `review.json` scritti dal test, mtime fissati con `utimesSync` e `deps.dir` iniettato. Un solo
  caso usa un vero repository Git temporaneo, per `stateDir`. Niente letture di file reali del
  repository: il test deve funzionare con una root che contiene symlink, perché il mutator lo
  esegue così. Se copi file, usa `cpSync` con `dereference: true`.
- Output di fase: `output/quality.json`, `output/review.json` e
  `output/stop-correzioni-001/handoff.md`, con il log di azioni e motivi e la riga `Dryer:`.
- Vietato toccare: `.claude/routing/delivery.cjs`, `icm.cjs`, `light-path.cjs`,
  `quality-receipt.cjs`, `autopilot.cjs`, `policy.cjs`, `.claude/hooks/validate-agent-brief.cjs`,
  `.claude/settings.json`, `install.cjs` e i test esistenti.

## Criteri di accettazione
Il verify fallisce se una delle condizioni seguenti non vale:
1. I file vietati sono identici a `553e31a` e nessun test esistente sotto `tests/` è cambiato.
2. Export e costanti sono quelli indicati; `testKey` è corretta su win32 e linux; `codeFiles` e
   `realFailure` sono conformi.
3. Su una fixture temporanea con due correzioni fallite, `guard` lancia il messaggio Blocco
   esatto, ricavato da decisione.md. Con un motivo di 19 caratteri lancia il messaggio Sintassi.
   Con `incerta` lancia il messaggio Incerta. Con una prova valida (soli test, pass, dopo il
   fallimento) restituisce `undefined`, e lo stesso con `plan` null.
4. `node --test tests/attempts.test.cjs` passa.
5. `node .claude/routing/quality-receipt.cjs check .icm/stop-correzioni/01_modulo --tests tests/attempts.test.cjs`
   passa: CRAP<10, dryer, mutanti uccisi o motivati come equivalenti con `review --equivalent`, e
   riga `Dryer:` coerente nell'handoff.

## Casi limite
JSON troncato, `plan.json` mancante, cartella con nome diverso da un UUID e `active.json` vengono
ignorati in silenzio. Si considerano gli ultimi 40 piani per (mtime, id). Più selettori dello stesso
test nello stesso piano contano come una sola correzione. Un piano di soli test non azzera la
catena. Su win32 il file del test si confronta in minuscolo.

## Criterio di arresto
Fermati quando il test mirato passa, CRAP<10, i mutanti sono uccisi o motivati e l'handoff è
scritto. Se un caso di decisione.md è contraddittorio, o servirebbe modificare un file vietato,
restituisci BLOCCATO.
