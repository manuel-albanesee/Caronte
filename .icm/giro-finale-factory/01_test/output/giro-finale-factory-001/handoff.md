# Handoff 01_test: mutanti rimasti e copie degli aiuti

## Mutanti sopravvissuti

| Mutante | Esito |
|---|---|
| `.claude/routing/rules.cjs:9` `delete !` e `!== -> ===` | uccisi da `rules: le tabelle annidate sono congelate` (`tests/ub-runners.test.cjs`) |
| `tools/static-analysis/lint-backlog.cjs:44` `0 -> 1` | ucciso da `withEntries: un elenco con una sola voce conta` (`tests/lint-backlog.test.cjs`) |
| `tools/static-analysis/lint.cjs:104` `1 -> 0` | ucciso da `readFiles: file non leggibile diventa fatal alla riga 1 colonna 1` (`tests/lint.test.cjs`) |
| `tools/ub-quality/bail-runner.cjs:82` `=== -> !==` | già ucciso da `tests/ub-runners-python.test.cjs`, che mancava tra i test scelti per la misura |

Ogni test nuovo è stato provato mettendo il mutante in una copia del progetto: fallisce con il mutante e passa senza.

## Equivalenti (non cambiano il comportamento)

- `requirements.cjs:42` (due mutanti): motivati in `.icm/requisiti-versione`.
- `eslint-runner.cjs:62`: provato con ESLint vero, le due varianti danno la stessa risposta.
- `lint-backlog.cjs:72` (due mutanti): i percorsi sono sempre diversi e l'ordinamento guarda solo il segno.
- `lint-backlog.cjs:120`: chi scrive la memoria mette sempre `version: 1`.
- `lint-tools.cjs:311`: lo zip esiste sempre, è appena stato letto.
- `ub-quality.cjs:36`: tutte le estensioni ammesse dal kit sono accettate anche da Dryer.
- `ub-quality.cjs:240`: `0 || 0` e `0 ?? 0` danno 0; il valore è un numero o assente.
- `ub-quality.cjs:412`: il file di copertura è cancellato prima del giro, quindi l'esito resta comunque negativo.
- `ub-quality.cjs:422` (`force`): la cartella è appena stata creata.
- `quality-receipt.cjs:576` (`block[1]` letto come `block[0]`): il testo in più è solo il tag `<modules>`, che la ricerca di `<module>` non trova.

## File grandi

`ub-quality.cjs` e `quality-receipt.cjs` sono misurati in due passaggi: prima i test veloci, poi quelli lenti sui soli mutanti rimasti o non coperti. Per `quality-receipt.cjs` il secondo passaggio usa solo i test che eseguono la riga cambiata, trovati con la copertura di ogni test. Controllo contro i falsi uccisi: con un commento aggiunto al codice tutti i test restano verdi. Nessun mutante chiede un test nuovo, quindi in quei file di test cambiano solo gli aiuti.

## Copie tolte

Dieci funzioni locali in sei file di test, sostituite da `put` e `tmpDir` di `tests/helpers/lint-fixture.cjs`. Le coppie viste da Dryer nei dieci file della fase passano da 17 a 0. Restano, perché fuori dall'elenco: `tmp` e `mk` in `tests/ub-quality.test.cjs`, `git` in `tests/lint-compare.test.cjs` e `tests/quality-receipt-runners.test.cjs`, più le copie nei test di altri lavori.

Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log d4096cccbc21

## Azioni e motivi

- Tolto `tests/eslint-runner.test.cjs` dagli output: il mutante è equivalente, un test non potrebbe ucciderlo.
- `put` accetta un testo assente e scrive un file vuoto: serviva a due dei file che avevano la copia.
- Crapper e mutator non si applicano alla fase: cambiano solo test.
