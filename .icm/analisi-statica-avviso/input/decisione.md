# Decisione: avviso, /correggi-lint, stop e CI (PR B2 dell'analisi statica)

Seconda parte di `.icm/analisi-statica-blocco/input/decisione.md` (punti (e), (f), (g), (h) e casi 14-16, 33-38), già decisa da decisione-opus e approvata dall'utente nelle sue linee. Qui i dettagli verificati sul codice dal coordinatore.

## Fasi

1. **01_elenco.** `tools/static-analysis/lint-backlog.cjs` (nuovo) e comandi `prune`, `groups [--max N]`, `notice` in `lint.cjs`. Test `tests/lint-backlog.test.cjs` (nuovo), `tests/lint.test.cjs`.
   - `prune(root, opts) -> { status, reason?, removed, entries, unused }`: rianalizza i soli file dell'elenco e quelli con eccezioni, toglie dall'elenco le voci sparite, non ne aggiunge mai; file cancellato: le sue voci spariscono. Le eccezioni non più usate si segnalano (`eccezione non più usata: <id>`), non si cancellano. Strumento mancante: nessuna scrittura.
   - `groups(baseline, exceptions, max = 5) -> [{ severity, path, entries }]`: stessa gravità e stesso file, al massimo `max` voci; ordine alta, media, bassa, poi file con più voci, poi percorso. Le eccezioni sono escluse.
   - `testsFor(root, rel, spawn) -> [percorsi]`: `git grep -l -F <nome file senza estensione> -- tests/`; se il file è un test, solo lui.
   - `noticeText(baseline, exceptions, expected, seen) -> { text, record }`; `runNotice(root, io, { home })`: sempre uscita 0; memoria `~/.caronte/lint-notice.json` `{ version: 1, projects: { <16 hex di sha256(percorso reale)>: { count, rulesSha256 } } }`, scrittura atomica, errori ignorati.
2. **02_avviso.** `.claude/hooks/lint-notice.cjs` (nuovo, piccolo): evento SessionStart, lancia `lint.cjs notice` con timeout 3 s e stampa `{ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }` solo se c'è testo; non fallisce mai. `.claude/settings.routing.example.json`: seconda voce SessionStart, matcher `^(startup|resume)$`, timeout 5. Il testo chiede a Claude di riferire l'avviso all'utente. `.claude/skills/correggi-lint/SKILL.md` (nuovo). Test `tests/lint-notice.test.cjs` (nuovo). Da verificare: come l'installatore unisce una voce nuova di SessionStart in un progetto già installato.
3. **03_stop_ci.** `.claude/routing/attempts.cjs`: legge `<piano>/quality/output/lint-failed.json` dei piani revisionati; ogni chiave conta come fallimento, un piano successivo di codice con `quality.json` che ha `lint` completa e senza quella chiave la azzera. Test `tests/attempts.test.cjs`. `.github/workflows/tests.yml`: lavoro `lint` su Ubuntu e Windows: installa lo strumento, `lint.cjs check --base <commit base della PR> --json <file cambiati>`, rosso con uscita diversa da 0 o `new` non vuoto. Documenti e previous-files.json.

## Testo dell'avviso

`Analisi statica: <N> problemi esistenti in <M> file (alta <A>, media <B>, bassa <C>), elenco in .caronte/lint/eslint-baseline.json. Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.` I numeri escludono le eccezioni. Si ripete solo se il numero cresce o cambiano le regole. Elenco obsoleto: `Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.` Elenco assente o vuoto: silenzio e nessuna scrittura.

## /correggi-lint

Un gruppo alla volta: `lint.cjs groups --max 5`, test con `testsFor`, una delega per gruppo (implementazione-sonnet per alta e media, implementazione-haiku per bassa), test mirati, `check`, revisione del diff, crapper e mutator sulle funzioni toccate, `prune`, commit separato `lint(<gravità>): <percorso> - <n> problemi (<regole>)`. Un falso allarme diventa un'eccezione motivata, solo con l'ok dell'utente. Arresto: elenco vuoto, 10 gruppi, stop dell'utente, 3 gruppi saltati di fila; un gruppo si salta dopo due correzioni fallite.
