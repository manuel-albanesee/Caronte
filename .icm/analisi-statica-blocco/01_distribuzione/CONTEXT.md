# 01_distribuzione - distribuire tools/static-analysis

Run `analisi-statica-blocco-001`, PR B1. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 1 di «Fasi di B1», con le sezioni (a) e F1.

## Obiettivo
Il kit installa e aggiorna tutti i file tracciati di `tools/static-analysis/`, compresi i due JSON di lock, e non distribuisce `.caronte/lint/*`.

## Input
- `../input/base.txt` e `../input/decisione.md`.
- `install.cjs`: `ptcLocalPrefix`, `kitAsset`, `presentExtraAssets`.
- `auto-update.cjs`: pathspec di `git ls-tree` in `snapshotAt`.
- `tests/kit-extra-assets.test.cjs`, cioè A10b: solo input, non si modifica.
- `tests/auto-update.test.cjs`: solo input, eseguito dal verify.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive codice, test e l'handoff `output/analisi-statica-blocco-001/handoff.md`. Nell'handoff mette la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>` e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta con `--tests tests/kit-static-analysis.test.cjs`. Lancia anche crapper e mutator ed esegue `check`.

## File esatti
- `install.cjs`: aggiungi `staticAnalysisPrefix = 'tools/static-analysis/'`, trattato come `ptcLocalPrefix` in `kitAsset`. La funzione `install` ha complessità enorme e non si tocca: i file di `tools/static-analysis` entrano tramite `presentExtraAssets`, con la nuova funzione `staticAnalysisFiles(root)`. Esporta `presentExtraAssets`.
- `auto-update.cjs`: aggiungi `'tools/static-analysis'` al pathspec di `git ls-tree`. `snapshotAt` è divisa in `treeEntries`, `blobRequest` e `readBlobs`; il corpo di `function snapshotAt` (dal nome alla prima riga che è solo `}`) deve contenere sia `ls-tree` sia `'tools/static-analysis'`, anche su righe diverse (per esempio in `const paths = [...]`).
- `tests/kit-static-analysis.test.cjs`: file nuovo.
- `tests/kit-extra-assets.test.cjs`: non si modifica (A10b non lo richiede, e quality-receipt rifiuta un output senza righe cambiate). Non è un output della fase.

## Casi (test in `tests/kit-static-analysis.test.cjs`)
- D1. Ogni file elencato da `git ls-files tools/static-analysis` è un asset (`kitAsset` restituisce `true`).
- D2. `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json` e qualunque altro file di `.caronte/lint/` non sono asset.
- D3. Un'installazione in una cartella temporanea copia `tools/static-analysis/`. Lì `ub-quality` trova `tools/static-analysis/lint.cjs`.
- D4. Il pathspec di `git ls-tree` (in `treeEntries`, usata da `snapshotAt`) include `tools/static-analysis`.

## Limiti
- I test girano senza rete e senza ESLint installato: niente `npm install` reale e niente spawn verso strumenti esterni.
- Nessun `skip`, `todo` od `only`.
- Non toccare i file delle fasi 02 e 03 né quelli in KEEP del verify. Fra questi: `.caronte/lint/eslint-baseline.json`, `.claude/routing/attempts.cjs` e `package.json`.

## Criteri di accettazione
- `install.cjs` e `auto-update.cjs` sono modificati rispetto alla base. `kitAsset` è vero per tutti i file di `tools/static-analysis` e falso per `.caronte/lint/*`.
- `require('./install.cjs').presentExtraAssets(root)` contiene `tools/static-analysis/lint.cjs` e `tools/static-analysis/eslint/package-lock.json`.
- Passa `node --test tests/kit-static-analysis.test.cjs tests/kit-extra-assets.test.cjs tests/auto-update.test.cjs`.
- In `kit-extra-assets.test.cjs` il numero di `test(` e di righe con `assert.` non scende rispetto alla base (il file resta invariato).
- La ricevuta di qualità è valida.

## Criterio di arresto
Fermati quando i casi D1-D4 passano e la riga Dryer è nell'handoff. Lascia `kit-extra-assets.test.cjs` com'è e scrivi il motivo nell'handoff.
