# Decisione: blocco dei problemi nuovi, avviso e /correggi-lint

Risposta di decisione-opus del 27/12/2026, riportata dal coordinatore con le correzioni F1-F6 in fondo, che prevalgono. Completa le sezioni 5, 6, 7 e 9 di `.icm/analisi-statica/input/decisione.md`, già approvate dall'utente. Due PR: **B1** (fasi 1-3) distribuzione, confronto con la base, blocco nella ricevuta; **B2** (fasi 4-5) avviso, `/correggi-lint`, stop con chiave `lint:`, passo CI.

Compromesso: il check non rilancia ESLint. La ricevuta è garantita da log, hash e testi correnti, come per `typecheck`. Rischio: un file diviso in due cambia le impronte e i suoi problemi vecchi risultano nuovi; le rinomine si riconoscono con Git, il resto si risolve con un'eccezione motivata.

## (a) Distribuzione

- `install.cjs`: prefisso `staticAnalysisPrefix = 'tools/static-analysis/'`, trattato come `ptcLocalPrefix` (`kitAsset`, e `walk('tools/static-analysis')` accanto a quello di ptc-local); vale anche per i due JSON del lockfile. `auto-update.cjs:35`: `'tools/static-analysis'` nel pathspec di `git ls-tree`.
- Non distribuiti: `.caronte/lint/*`, dati del progetto.
- Test: ogni file di `git ls-files tools/static-analysis` è un asset; A10b estesa se serve.
- Scartata: file singoli in `extraAssets`, si dimentica un modulo nuovo.

## (b) Base del confronto

- `ub-quality.cjs` legge `baseCommit` da `<ricevuta>/output/review.json` con `readReviewBase(root, receipt) -> { base } | { error }`; valido solo un hash di 40 o 64 esadecimali.
- Manca: uscita 1, nessuna ricevuta, `lint non eseguito: review.json assente o senza baseCommit; esegui prima la revisione`. Commit assente dal clone: `lint non eseguito: base <sha> non trovata nel repository; esegui git fetch`.
- Rinomine: `git diff -M --name-status <base>` dà il vecchio percorso; le impronte del testo base si calcolano con il percorso corrente. File assente alla base: testo vuoto, tutto nuovo.
- Nel check `lint.base` è uguale a `review.baseCommit`.

## (c) Chiave `lint`

Schema 2: `{ analyzer, tool, rulesSha256, command, exit, base, files: [percorsi], new, old, fixed, excepted, log, logSha256 }`; voci `{ id, rule, severity, path, line, message }`, in `excepted` anche `reason`; oppure `{ skipped: 'nessun file JS/TS' }`.

`tools/static-analysis/lint-compare.cjs` (nuovo):
- `classify(current, base, exceptions) -> { new, old, fixed, excepted }`: `excepted` = correnti con eccezione di pari id, regola e percorso; `new` = correnti non nella base e senza eccezione; `old` = correnti nella base e senza eccezione; `fixed` = base non più presenti; `fatal` sempre in `new`.
- `readExceptions(root) -> { entries, errors }`; file assente: nessuna.
- `baseTexts(root, base, files, spawn) -> [{ path, text }] | { reason }`.
- `compare(root, files, base, opts) -> { status, reason?, result? }`; `runAnalyzer` si divide in lettura dei file e `analyzeSent(root, sent, opts)`, usata anche per il testo base.

`lint.cjs`:
- `check --base <sha> --json <file...>` stampa `{ version: 1, analyzer, tool, rulesSha256, base, files, texts: { percorso: sha256 }, new, old, fixed, excepted }`. Uscite: 0 eseguita (anche con nuovi), 1 non eseguita, 2 uso, 3 strumento mancante. `check` senza `--base` resta com'è.
- `expected` stampa `{ tool, rulesSha256, since }` senza ESLint; `since` è `RULES_SINCE` in `eslint-rules.cjs`, bloccata da un test insieme a `rulesSha256()`.
- `old <file...>` stampa le voci dell'elenco per quei file: `<percorso>:<riga> <regola> [<gravità>] <messaggio> (<id>)`.

`ub-quality.cjs`: `lintStep(ctx, o, tests) -> { code, entry }` come `typecheckStep`. Il log è lo stdout JSON esatto. Con problemi nuovi: una riga per voce (`lint: nuovo <regola> in <percorso>:<riga> (<id>)` o `lint non eseguito su <percorso>: <messaggio>`), scrive `output/lint-failed.json` `{ version: 1, keys: ['lint:<percorso>:<regola>'], logSha256 }`, uscita 1 senza ricevuta, prima della copertura. Riepilogo: `lint: <N> nuovi, <O> vecchi, <F> corretti, <E> eccezioni`.

`.claude/routing/lint-receipt.cjs` (nuovo, senza require di tools/): `lintReasons({ root, quality, outputs, review, spawn, handoff }, { logReason, readOpt }) -> string[]`, chiamata in `collectReasons` dopo `typecheckReasons`; in quality-receipt.cjs al massimo 3 righe in più. Funzioni piccole: `needsLint`, `missingReasons`, `skippedReasons`, `shapeReasons`, `expectedOf` (lancia `lint.cjs expected`), `rulesReasons`, `logReasons`, `textReasons`, `coverageReasons`, `findingReasons`, `exceptionReasons`, `oldReasons`.

Messaggi: quelli della sezione 7 già approvata, più:
- `lint: base diversa da review.json: rigenera la ricevuta`
- `lint: log diverso dalla ricevuta: rigenera la ricevuta`
- `lint: <percorso> cambiato dopo l'analisi: rigenera la ricevuta`
- `lint: eccezione assente da .caronte/lint/eslint-exceptions.json: <id>`
- `lint: tools/static-analysis assente: aggiorna il kit Caronte`
- `lint: problema vecchio non corretto né citato nell'handoff: <id>`

`new: []` falso: lo fermano insieme hash del log, log uguale alla ricevuta, `texts` uguali ai file attuali, `files` che copre ogni output JS/TS.

## (d) Compatibilità

- Schema 1: nessun motivo. Schema 2 senza `lint`: `lint mancante: rigenera la ricevuta` solo con output JS/TS e `review.reviewedAt >= LINT_FROM` (costante in lint-receipt.cjs, F4).
- `lint: regole o versione diverse da quelle attese` solo se `review.reviewedAt >= expected.since`: una ricevuta chiusa con le regole di allora resta valida.
- Strumento mancante: ub-quality esce con 1, senza ricevuta, con `lint non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install`; cartella assente: `lint non eseguito: tools/static-analysis assente; aggiorna il kit Caronte`. L'unico salto valido è `nessun file JS/TS`, verificato sugli output.

## (e) CI (fase 5)

Test con analizzatore finto; prova reale in locale (caso 32). Passo CI su Linux e Windows: `lint-tools.cjs install` con cache sul lockfile, poi `lint.cjs check --base <merge-base> --json <file cambiati>`; fallisce con uscita diversa da 0 o `new` non vuoto. Se l'installazione supera 120 s resta solo su Linux.

## (f) Avviso (fase 4)

`tools/static-analysis/lint-backlog.cjs`: `noticeText(baseline, exceptionIds, expected, seen) -> { text, record }`, `runNotice(root, io, { home })`; comando `lint.cjs notice`, sempre uscita 0. Elenco assente o vuoto: silenzio. Frase della sezione 6 solo la prima volta, se il numero cresce o se cambiano le regole. Memoria `~/.caronte/lint-notice.json`, per progetto (sha256 del percorso reale), scrittura atomica, errori ignorati. Aggancio: evento SessionStart (F3).

## (g) Stop (fase 5)

`.claude/routing/attempts.cjs` legge anche `output/lint-failed.json`: ogni chiave conta come un test fallito; un piano successivo con `quality.lint` completo e senza quella chiave vale come superato. Riga in CONSEGNA.md.

## (h) Eccezioni

`.caronte/lint/eslint-exceptions.json`, scritto dal worker della fase 2; id, regola e percorso si copiano dalla voce dell'elenco (`lint.cjs old <file>`). Cinque voci: light-path.cjs:178 no-element-overwrite, tre sonarjs/hashing dove Git impone sha1, una sonarjs/code-eval in un test. Motivo di almeno 20 caratteri, vero per il caso. Avviso e `groups` escludono le eccezioni.

## (i) Problemi vecchi nei file toccati

Paragrafo in CONSEGNA.md: prima della delega il coordinatore lancia `lint.cjs old <file del piano>` e copia le righe in FATTI; il worker li corregge nella stessa fase, commit separato; quelli rimasti si citano nell'handoff con id e motivo. Lo controlla `oldReasons` nelle fasi con handoff; nel percorso leggero il coordinatore, in revisione.

## (l) TLA+ e Z3

Non servono: differenze tra insiemi finiti, nessuna concorrenza. Il registro del confronto riporta l'esito.

## Fasi di B1

1. **Distribuzione.** File: `install.cjs`, `auto-update.cjs`, `tests/kit-static-analysis.test.cjs` (nuovo), `tests/kit-extra-assets.test.cjs` solo se A10b lo richiede. Criteri: ogni file di tools/static-analysis è un asset, `.caronte/lint/*` no; un'installazione in una cartella temporanea li copia e `ub-quality` lì trova `lint.cjs`; l'aggiornamento automatico li include.
2. **Confronto con la base.** File: `lint-compare.cjs`, `lint.cjs`, `eslint-rules.cjs` (`RULES_SINCE`), `eslint-exceptions.json`, `tests/lint-compare.test.cjs` (nuovo), `tests/lint.test.cjs`, `tests/eslint-rules.test.cjs`. Criteri: casi 1-3, 13, 17-20; le cinque eccezioni valide contro l'elenco; `check` non scrive mai l'elenco.
3. **Blocco nella ricevuta.** File: `ub-quality.cjs`, `lint-receipt.cjs`, `quality-receipt.cjs`, `tests/lint-receipt.test.cjs` (nuovo), `tests/ub-quality-lint.test.cjs`, `tests/quality-receipt-lint.test.cjs` (nuovo, integrazione), CONSEGNA.md, SKILL ub-mode, CHANGELOG, GUIDA, previous-files.json, decisione in docs. Criteri: casi 4-12, 21-31; le ricevute chiuse restano valide; caso 32 in locale; cinque problemi vecchi di ub-quality.cjs corretti o citati.

## Casi di prova

1 nuovo su riga non cambiata: `new`. 2 problema spostato: `old`. 3 file nuovo: tutto `new`. 4 eccezione valida: `excepted`; motivo di 19 caratteri: rifiuto. 5 chiave assente con `.cjs` dopo LINT_FROM: rifiuto; soli `.md`: no. 6 `skipped: 'strumento mancante'`: rifiuto con comando. 7 forma incompleta. 8 rulesSha256 diverso dopo `since`. 9 file del piano non analizzato. 10 problema nuovo con percorso, riga, regola, id. 11 log alterato; log con hash giusto ma diverso dalla ricevuta. 12 schema 1. 13 `fatal`. 14 prune. 15 groups. 16 noticeText. 17 file rinominato: `old`. 18 base assente. 19 eccezione prima di `old`. 20 eccezione con regola o percorso diversi: non vale. 21 review.json assente. 22 strumento mancante in ub-quality. 23 cartella assente. 24 problema nuovo in ub-quality: uscita 1, lint-failed.json, mutator non lanciato. 25 ricevuta vecchia senza `lint`: valida. 26 regole vecchie prima di `since`: valida. 27 base diversa da review. 28 file cambiato dopo l'analisi. 29 eccezione assente dal file. 30 salto con output `.cjs`. 31 vecchio non citato nell'handoff: rifiuto; citato: no. 32 prova completa con ESLint vero in un repository temporaneo: nuovo, ub-quality esce 1; tolto, ricevuta valida; reintrodotto con `new: []` a mano, rifiuto. 33-36 avviso (silenzio, crescita, regole cambiate, memoria illeggibile). 37 due fallimenti con la stessa chiave bloccano. 38 PREMESSA sblocca; un superato azzera.

## Correzioni del coordinatore

- F1. Verificato: install.cjs ha già prefisso e `walk` per ptc-local (righe 19, 26, 140); auto-update.cjs riga 35; lo stop vive in `.claude/routing/attempts.cjs`, con test `tests/attempts.test.cjs` e `tests/attempts-hook.test.cjs`.
- F2. I problemi vecchi restano non bloccanti: si rifiuta solo il silenzio nell'handoff, come per le coppie del dryer.
- F3. delegation-context.cjs è agganciato a SubagentStart, non a SessionStart: l'avviso è una seconda voce SessionStart (`^(startup|resume)$`, timeout 5) nelle settings di esempio, decisa in B2.
- F4 (superata da F7). `LINT_FROM` = `2026-12-29T00:00:00.000Z`: altri lavori in corso chiudono ricevute prima che questa PR sia in main. ub-quality scrive comunque la chiave da subito.
- F5. `ub-quality.cjs --check` segnala anche l'analisi statica mancante, con il comando di installazione.
- F6 (superata da F9). `tests/quality-receipt.test.cjs` (lungo e lento) non si tocca: l'integrazione sta in un file nuovo e la sua riga 1119 resta nell'elenco per `/correggi-lint`.
- F7. Niente data: supera F4 e la condizione su `reviewedAt` del punto (d). Provato su Caronte: con una data, 33 test che costruiscono ricevute vere diventerebbero rossi da soli il 29/12. Al suo posto `review()` in quality-receipt.cjs scrive `lintRequired: true` in review.json; senza `lint` il rifiuto scatta solo se `review.lintRequired === true`. Le ricevute già chiuse non hanno il campo e restano valide. `since` per le regole resta com'è.
- F8. `expectedOf` cerca lint.cjs accanto al kit (`path.join(__dirname, '..', '..', 'tools', 'static-analysis', 'lint.cjs')`), non nella root del progetto controllato, come già fa ub-quality.cjs.
- F9. Supera F6: `tests/quality-receipt.test.cjs`, `tests/quality-receipt-runners.test.cjs`, `tests/ub-quality.test.cjs` e `tests/ub-quality-select-ts.test.cjs` cambiano nella fase 3 solo negli aiuti che costruiscono ricevute (nuovo aiuto comune `tests/helpers/lint-fixture.cjs` con una chiave `lint` valida e il suo log, e una risposta finta di `lint.cjs check --base --json`). Nessuna asserzione cambia, salvo la riga 1119 di quality-receipt.test.cjs (il `delete` inefficace), corretta perché il file è toccato.
- F10. `.gitignore` in fase 2: una riga `!/.caronte/lint/eslint-exceptions.json`. Le eccezioni devono stare in Git.
