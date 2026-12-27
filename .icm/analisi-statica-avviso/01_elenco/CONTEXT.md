# 01_elenco - elenco, gruppi e avviso in lint-backlog.cjs

Run `analisi-statica-avviso-001`, PR B2. Base: `../input/base.txt` (commit `91c8fc4`). La decisione è `../input/decisione.md`, fase 1 e «Testo dell'avviso»; la parte generale è in `.icm/analisi-statica-blocco/input/decisione.md`, punti (e)-(f) e casi 14-16, 33-36. Nessuna dipendenza. I percorsi del repository sono relativi alla root, da cui si eseguono i comandi.

## Obiettivo
Un modulo nuovo, `tools/static-analysis/lint-backlog.cjs`, gestisce l'elenco dei problemi esistenti: pulizia, gruppi da correggere e avviso. `lint.cjs` espone i comandi `prune`, `groups [--max N]` e `notice`.

## Input
- `../input/base.txt` e `../input/decisione.md`.
- In sola lettura: `tools/static-analysis/lint-compare.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/lint-tools.cjs`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `tests/kit-static-analysis.test.cjs`.
- Da modificare: `tools/static-analysis/lint.cjs` e, se serve, `tests/lint.test.cjs`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive codice, test e l'handoff `output/analisi-statica-avviso-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>` e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta con `--tests tests/lint-backlog.test.cjs tests/lint.test.cjs`. Lancia crapper e mutator ed esegue `check`.

## File esatti
- `tools/static-analysis/lint-backlog.cjs` (nuovo, assente nella base). Esporta `prune`, `groups`, `testsFor`, `noticeText` e `runNotice`.
- `tools/static-analysis/lint.cjs`: aggiungi `prune`, `groups` e `notice` a `COMMANDS` e a `USAGE`. Il file deve risultare modificato rispetto alla base.
- Test: `tests/lint-backlog.test.cjs` (nuovo) e `tests/lint.test.cjs`.

## Firme e formati controllati dal verify
Una voce dell'elenco ha la forma `{ id, rule, severity: 'alta'|'media'|'bassa', path, line, message }`. Un'eccezione ha la forma `{ id, rule, path, reason }`. L'elenco ha la forma `{ version: 1, analyzer, tool, rulesSha256, files, entries }`.
- `groups(baseline, exceptions, max = 5) -> [{ severity, path, entries }]`. Le voci con id tra le eccezioni sono escluse. Ogni gruppo riunisce voci con la stessa gravità e lo stesso file, al massimo `max`. L'ordine è: gravità (alta, media, bassa), poi file con più voci in quella gravità, poi percorso. Esempio del verify con `max = 2`: alta `b.cjs` (2 voci) prima di alta `a.cjs` (1 voce). Con `max = 1` il gruppo da 2 si divide in due gruppi consecutivi.
- `noticeText(baseline, exceptions, expected, seen) -> { text, record }`. `expected` vale `{ tool, rulesSha256, since }`, come l'uscita di `lint.cjs expected`. `record` ha esattamente le chiavi `count` e `rulesSha256`. `count` conta le voci senza eccezione e `rulesSha256` è quello dell'elenco.
  - Se `seen` è assente, se `count > seen.count` o se `rulesSha256 !== seen.rulesSha256`, `text` è il testo completo. Se il numero è uguale o sceso, con le stesse regole, `text` è vuoto o falsy.
  - Se `baseline.tool !== expected.tool` o `baseline.rulesSha256 !== expected.rulesSha256`, `text` è il testo «elenco obsoleto».
  - Se non resta nessuna voce, `text` è vuoto o falsy.
- Testo completo, carattere per carattere (N voci, M file distinti, A/B/C per gravità, eccezioni escluse):
  `Analisi statica: <N> problemi esistenti in <M> file (alta <A>, media <B>, bassa <C>), elenco in .caronte/lint/eslint-baseline.json. Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.`
- Testo «elenco obsoleto»: `Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.`
- `runNotice(root, io, { home }) -> 0`. Restituisce sempre 0. `io` vale `{ out, err }`. Se l'elenco è assente o vuoto non stampa niente e non scrive niente in `home`. La memoria è `<home>/.caronte/lint-notice.json`, nella forma `{ version: 1, projects: { <K>: { count, rulesSha256 } } }`. `K` sono i primi 16 hex di `sha256(fs.realpathSync(root))`. La scrittura è atomica e gli errori si ignorano. Se la memoria è illeggibile, conta come assente (caso 36).
- `testsFor(root, rel, spawn) -> [percorsi]`. Usa `git grep -l -F <nome senza estensione> -- tests/`. `testsFor(root, 'tools/static-analysis/lint-compare.cjs')` include `tests/lint-compare.test.cjs`. Se `rel` è un test, restituisce soltanto `[rel]`.
- `prune(root, opts) -> { status, reason?, removed, entries, unused }`. Rianalizza soltanto i file dell'elenco e quelli con eccezioni. Toglie le voci sparite, non ne aggiunge e conserva `version`, `tool` e `rulesSha256`. Le voci di un file cancellato spariscono (caso 14). Le eccezioni non più usate si segnalano con `eccezione non più usata: <id>`, senza cancellarle.
- CLI, eseguita con `node tools/static-analysis/lint.cjs <comando>` nella cartella del progetto:
  - `groups --max 2`: uscita 0, e lo stdout contiene il `path` del primo gruppo.
  - `notice`: uscita 0, e lo stdout (trim) è il testo di `noticeText`. La home è `HOME`/`USERPROFILE`. Ripetuto senza cambiamenti, stampa vuoto.
  - `prune`: se ESLint è installato (`lint-tools.cjs check` esce 0), esce 0 e riscrive l'elenco. Se ESLint manca, esce 3 (`EXIT_TOOL_MISSING`) e non scrive niente.

## Limiti
- Il verify rifiuta modifiche, rispetto alla base, a `.caronte/lint/eslint-baseline.json`, `install.cjs`, `auto-update.cjs`, `package.json`, `CLAUDE.md`, `.claude/routing/icm.cjs`, `delivery.cjs`, `quality-receipt.cjs`, `lint-receipt.cjs`, `.claude/hooks/delegation-context.cjs` e `tools/ub-quality/ub-quality.cjs`. Anche i comandi provati non devono modificare l'elenco.
- Nei test unitari usa uno spawn finto e home temporanee. In `tests/lint-backlog.test.cjs` non sono ammessi `skip`, `todo` od `only`, salvo uno skip con un messaggio che contiene «lint» o «eslint».
- In `tests/lint.test.cjs` e `tests/kit-static-analysis.test.cjs` il numero di `test(` e di righe con `assert.` non scende.
- Non toccare i file delle fasi 02 e 03.

## Criteri di accettazione
- Passa `node --test tests/lint-backlog.test.cjs tests/lint.test.cjs tests/kit-static-analysis.test.cjs`.
- Il verify prova le funzioni con dati finti e i comandi sul repository reale, come descritto sopra. La ricevuta di qualità con i test veloci è valida.

## Criterio di arresto
Fermati quando sono coperti i casi 14-16 e 33-36, passano i test mirati e l'handoff contiene la riga Dryer.
