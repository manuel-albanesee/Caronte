# 03_blocco - blocco nella ricevuta di qualità

Run `analisi-statica-blocco-001`, PR B1. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 3, con le sezioni (b), (d), (e), (i) e le correzioni F7-F10 (F7 supera F4, F9 supera F6). Dipende da `02_confronto`.

## Obiettivo
Un problema lint nuovo blocca la consegna. `ub-quality` esce con 1 e scrive `lint-failed.json`. `quality-receipt check` rifiuta una ricevuta che ha `lint` incoerente o non ha `lint` con `review.lintRequired === true` (F7). Le ricevute già chiuse non hanno il campo e restano valide.

## Input
- `../input/base.txt`, `../input/decisione.md` e l'handoff della fase 02.
- In sola lettura: `tools/static-analysis/lint.cjs` e `tools/static-analysis/lint-compare.cjs`.
- Da adattare solo negli aiuti (F9): i quattro test esistenti elencati sotto «File esatti».

## Chi scrive cosa
- Il worker (implementazione-sonnet) scrive codice, test, documenti e l'handoff con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive `quality.json`, `review.json` e la ricevuta con `--tests tests/lint-receipt.test.cjs tests/ub-quality-lint.test.cjs tests/quality-receipt-lint.test.cjs` (solo i test veloci, F9). Lancia anche crapper e mutator ed esegue `check`.

## File esatti
- `tools/ub-quality/ub-quality.cjs`: esporta `readReviewBase` (sezione b) e `lintStep` (sezione d), che lavora come `typecheckStep`. Scrive `output/lint-failed.json` nella forma della sezione (d).
- `.claude/routing/lint-receipt.cjs` (nuovo, senza require di `tools/`): esporta `lintReasons` e le funzioni piccole della sezione (e). Nessuna data `LINT_FROM` (F7): senza `lint` rifiuta solo se `review.lintRequired === true`; `since` per le regole resta.
- `.claude/routing/quality-receipt.cjs`: `review()` scrive `lintRequired: true` in review.json (F7) e `collectReasons` chiama `lintReasons` dopo `typecheckReasons`. Il file cresce al massimo di 4 righe.
- Test: `tests/lint-receipt.test.cjs` (nuovo), `tests/ub-quality-lint.test.cjs` e `tests/quality-receipt-lint.test.cjs` (nuovo, di integrazione).
- Aiuti di test (F9): `tests/helpers/lint-fixture.cjs` (nuovo) con una chiave `lint` valida, il suo log e una risposta finta di `lint.cjs check --base --json`. Lo usano `tests/quality-receipt.test.cjs`, `tests/quality-receipt-runners.test.cjs`, `tests/ub-quality.test.cjs` e `tests/ub-quality-select-ts.test.cjs`, che cambiano solo negli aiuti che costruiscono ricevute. Nessuna asserzione cambia, salvo la riga 1119 di `tests/quality-receipt.test.cjs` (il `delete` inefficace), da correggere.
- Documenti: `.claude/routing/CONSEGNA.md`, che riceve il paragrafo (i) con `lint.cjs old`. Inoltre `.claude/skills/ub-mode/SKILL.md`, `CHANGELOG.md`, `GUIDA.md` e `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`.
- `previous-files.json`: per ub-quality.cjs, SKILL ub-mode, CONSEGNA.md e quality-receipt.cjs aggiungi in `sidebarHashes` l'hash della versione base.

## Firme e messaggi
Firme e testi esatti dei motivi sono nelle sezioni (b), (d) ed (e) della decisione. Non riformularli.

## Casi (dalla riga «Casi di prova» della decisione)
- Casi 4-12: eccezione valida e motivo di 19 caratteri; chiave assente con `lintRequired: true` e output `.cjs` (soli `.md`: nessun rifiuto); strumento mancante; forma incompleta; rulesSha256 diverso dopo `since`; file non analizzato; problema nuovo; log alterato; schema 1.
- Casi 21-31: review.json assente; strumento mancante in ub-quality; cartella assente; problema nuovo con uscita 1, lint-failed.json e mutator non lanciato; ricevuta vecchia senza `lintRequired` valida; regole vecchie prima di `since`; base diversa da review; file cambiato dopo l'analisi; eccezione assente dal file; salto con output `.cjs`; vecchio non citato nell'handoff.
- Caso 32: prova completa con ESLint vero in un repository temporaneo, solo in locale. Se ESLint manca, il test si salta con un messaggio che contiene «lint» o «eslint».
- Correggi i cinque problemi vecchi di `ub-quality.cjs` (`lint.cjs old tools/ub-quality/ub-quality.cjs`), oppure citali nell'handoff con id e motivo.

## Limiti
- Nei test unitari usa uno spawn finto.
- Gli unici salti ammessi sono quelli del caso 32. Nessun `todo` od `only`.
- Nei quattro test esistenti del F9 non cambiare asserzioni (salvo la riga 1119) e non ridurre `test(` né le righe con `assert.`.
- Non toccare i file delle fasi 01 e 02 né `.claude/routing/attempts.cjs`, che appartiene alla fase 5.

## Criteri di accettazione
- Il verify controlla questi punti: `lint-receipt.cjs` è nuovo, non ha require di `tools/`, contiene `lintRequired` ed esporta `lintReasons`. `tests/helpers/lint-fixture.cjs` è nuovo.
- `quality-receipt.cjs` cresce al massimo di 4 righe, contiene `lintRequired: true`, richiede `lint-receipt` e chiama `lintReasons` dopo `typecheckReasons`.
- `ub-quality.cjs` esporta `readReviewBase` e `lintStep` e contiene `lint-failed.json`.
- `CONSEGNA.md` contiene `lint.cjs old`. Gli hash in `previous-files.json` sono presenti.
- Il numero di `test(` e di righe con `assert.` di `ub-quality-lint.test.cjs` e dei quattro test del F9 non scende rispetto alla base. `tests/quality-receipt.test.cjs` risulta modificato.
- Passano i test mirati e i quattro test del F9 (il verify li esegue tutti). La ricevuta, con i soli test veloci, è valida.

## Criterio di arresto
Fermati quando passano i casi 4-12 e 21-31, il caso 32 è stato eseguito in locale (esito nell'handoff) e la riga Dryer è nell'handoff.
