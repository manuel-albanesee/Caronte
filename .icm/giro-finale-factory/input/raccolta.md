# Raccolta: giro completo finale della Software Factory

Base: vedi base.txt (main con tutte le 13 priorità). Il giro (crapper, Dryer, mutator con `--mutate-all`) riguarda i 24 file di codice della Software Factory che la verifica formale (PR 62) non ha già misurato.

## Mutanti sopravvissuti nei file piccoli
- `.claude/routing/rules.cjs:9` (`delete !`, `!== -> ===`): nessun test controlla che le tabelle annidate siano congelate. Test in `tests/ub-runners.test.cjs`: `Object.isFrozen` su RUNNERS, RUNNERS.node, RUNNERS.node.prefix, TS_MAP['.js'], OPAQUE.
- `tools/static-analysis/lint-backlog.cjs:44` (`> 0 -> > 1`): elenco con una sola voce. Test in `tests/lint-backlog.test.cjs`.
- `tools/static-analysis/lint.cjs:104` (`line: 1 -> 0`): la voce `fatal` di un file non leggibile ha line 1 e column 1. Test in `tests/lint.test.cjs`.
- Equivalenti: `eslint-runner.cjs:62` (`ignore: false -> true`: provato con la versione vera di ESLint su `node_modules/`, `.git/`, `coverage/`, una cartella nascosta e un file fuori dalla radice, le due varianti danno la stessa risposta; la configurazione costruita non ha voci `ignores`, i percorsi ignorati per difetto restano ignorati in entrambi i casi e `node_modules` è già escluso da `lint.cjs:13`; `tests/eslint-runner.test.cjs` non cambia); `lint-backlog.cjs:120` (`version: 1 -> 0` nella memoria vuota: `remember` scrive sempre `version: 1` letterale e nessuno legge `memory.version` dopo `readMemory`); `lint-backlog.cjs:72` (`< -> <=` e `1 -> 0`: i percorsi sono sempre diversi e l'ordinamento guarda solo il segno negativo); `lint-tools.cjs:311` (`force`: lo zip esiste sempre, è appena stato letto); `requirements.cjs:42` (già motivati in `.icm/requisiti-versione`).
- Già coperto: `tools/ub-quality/bail-runner.cjs:82` (`=== -> !==`) è già ucciso da `tests/ub-runners-python.test.cjs:104`, che mancava nei test scelti per la misura: nessun test nuovo.

## Mutanti dei due file grandi
`tools/ub-quality/ub-quality.cjs` e `.claude/routing/quality-receipt.cjs`: giro in corso. I test per i casi trovati vanno in `tests/ub-quality.test.cjs`, `tests/quality-receipt-runners.test.cjs`, `tests/ub-quality-select-ts-mutate.test.cjs`, già nella fase 01.

## Copie degli aiuti nei test (promesso nella PR 64)
`tests/helpers/lint-fixture.cjs` esporta già `put(root, rel, text)` e `tmpDir(prefix)` (percorso reale, pulizia a fine processo). Usarli al posto delle copie locali in: `tests/ub-quality-select-ts.test.cjs` (mkdir, put), `tests/ub-quality-select-ts-mutate.test.cjs` (mkdir, put), `tests/lint-compare.test.cjs` (tmp, write), `tests/ub-quality-metrics.test.cjs` (tmp, put), `tests/ub-quality.test.cjs` (putFile), `tests/quality-receipt-runners.test.cjs` (put). `put` deve accettare `text = ''`. Le altre copie, in test di altri lavori, restano e si contano nel riepilogo.

## Riepilogo
Nuova sezione «Giro completo finale» in coda a `docs/confronto-formale.md`: tabella file, mutanti misurati, uccisi, sopravvissuti prima, test aggiunti, equivalenti; copie tolte; limiti. Voce in CHANGELOG.md.
