# 01_distribuzione - distribuire tools/static-analysis

Run `analisi-statica-blocco-001`, PR B1. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 1 di «Fasi di B1», con le sezioni (a) e F1.

## Obiettivo
Il kit installa e aggiorna tutti i file tracciati di `tools/static-analysis/`, compresi i due JSON di lock, e non distribuisce `.caronte/lint/*`.

## Input
- `../input/base.txt` e `../input/decisione.md`.
- `install.cjs`: riga 19 `ptcLocalPrefix`, riga 26 `kitAsset`, riga 140 `walk('tools/ptc-local')`.
- `auto-update.cjs`: riga 35, pathspec di `git ls-tree`.
- `tests/kit-extra-assets.test.cjs`, cioè A10b.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive codice, test e l'handoff `output/analisi-statica-blocco-001/handoff.md`. Nell'handoff mette la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>` e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta con `--tests tests/kit-static-analysis.test.cjs tests/kit-extra-assets.test.cjs`. Lancia anche crapper e mutator ed esegue `check`.

## File esatti
- `install.cjs`: aggiungi `staticAnalysisPrefix = 'tools/static-analysis/'`, trattato come `ptcLocalPrefix` in `kitAsset`. Aggiungi `walk('tools/static-analysis')` accanto a quello di ptc-local.
- `auto-update.cjs`: aggiungi `'tools/static-analysis'` al pathspec di `git ls-tree`.
- `tests/kit-static-analysis.test.cjs`: file nuovo.
- `tests/kit-extra-assets.test.cjs`: modificalo solo se A10b lo richiede, senza togliere test né assert.

## Casi (test in `tests/kit-static-analysis.test.cjs`)
- D1. Ogni file elencato da `git ls-files tools/static-analysis` è un asset (`kitAsset` restituisce `true`).
- D2. `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json` e qualunque altro file di `.caronte/lint/` non sono asset.
- D3. Un'installazione in una cartella temporanea copia `tools/static-analysis/`. Lì `ub-quality` trova `tools/static-analysis/lint.cjs`.
- D4. Il pathspec di `git ls-tree` in `snapshotAt` include `tools/static-analysis`.

## Limiti
- I test girano senza rete e senza ESLint installato: niente `npm install` reale e niente spawn verso strumenti esterni.
- Nessun `skip`, `todo` od `only`.
- Non toccare i file delle fasi 02 e 03 né quelli in KEEP del verify. Fra questi: `.caronte/lint/eslint-baseline.json`, `.claude/routing/attempts.cjs` e `package.json`.

## Criteri di accettazione
- `install.cjs` e `auto-update.cjs` sono modificati rispetto alla base. `kitAsset` è vero per tutti i file di `tools/static-analysis` e falso per `.caronte/lint/*`.
- `install.cjs` contiene `walk('tools/static-analysis')`.
- Passa `node --test tests/kit-static-analysis.test.cjs tests/kit-extra-assets.test.cjs`.
- In `kit-extra-assets.test.cjs` il numero di `test(` e di righe con `assert.` non scende rispetto alla base.
- La ricevuta di qualità è valida.

## Criterio di arresto
Fermati quando i casi D1-D4 passano e la riga Dryer è nell'handoff. Se A10b non richiede modifiche, lascia `kit-extra-assets.test.cjs` com'è e scrivi il motivo nell'handoff.
