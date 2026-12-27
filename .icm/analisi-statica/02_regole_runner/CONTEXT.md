# 02_regole_runner — regole chiuse, configurazione, runner e analizzatori

Run `analisi-statica-001`, base in `../input/base.txt`. Precondizione: la fase 01 è valida. Decisione: `../input/decisione.md`, punti 1, 3 e 10 (fase 2), casi A5, A6, A16, A18 del punto 9. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Fissare l'insieme chiuso di regole con la loro gravità e l'impronta delle regole. La configurazione ESLint va costruita con una funzione pura. Il runner gira in un processo figlio che usa lo strumento installato, e un registro elenca gli analizzatori.

## Input
- `../input/base.txt`, `../input/decisione.md`, `../01_installazione/output/analisi-statica-001/handoff.md`
- dalla root, in sola lettura: `tools/static-analysis/lint-tools.cjs`, `tools/static-analysis/eslint/package.json`

## Chi scrive cosa
- Il worker scrive il codice, i test e l'handoff `output/analisi-statica-001/handoff.md`, con la riga Dryer.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta (`--tests tests/eslint-rules.test.cjs tests/eslint-runner.test.cjs`), lancia crapper e mutator ed esegue `check`.

## File esatti (dalla root)
- `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/analyzers.cjs` (nuovi)
- `tests/eslint-rules.test.cjs`, `tests/eslint-runner.test.cjs` (nuovi)

## Firme
- `eslint-rules.cjs`:
  - `RULES` ha la forma `{ '<id>': { severity: 'alta'|'media'|'bassa', options? } }`. Contiene le 21 regole `sonarjs/` accese del punto 3 corretto da E9 e `no-unused-vars` (media), 22 in tutto, con `options` uguali a quelle del punto 3 in un oggetto semplice.
  - `OFF` e `TEST_OFF` hanno la forma `{ '<id>': '<motivo>' }`. OFF ha 13 voci: le 10 del punto 3, `sonarjs/no-unused-vars` compresa, più le 3 spente da E9 (`sonarjs/no-unenclosed-multiline-block`, `sonarjs/updated-loop-counter`, `sonarjs/no-control-regex`) con i motivi indicati in E9. TEST_OFF ha 3 voci.
  - `TEST_FILE` è la regex del punto 3 (stessa `source`). `LINT_FILE` accetta `.js .mjs .cjs .jsx .ts .tsx .mts .cts`.
  - `rulesSha256(rules = RULES, testOff = TEST_OFF, pinned = lintTools.PINNED)` restituisce uno sha256 esadecimale di una serializzazione canonica (chiavi ordinate).
- `eslint-runner.cjs`:
  - Legge da stdin `{ toolsDir, root, files: [{ path, text }] }` e scrive su stdout `[{ path, ruleId, line, column, message }]`.
  - Carica eslint, sonarjs e il parser da `toolsDir/node_modules` con `createRequire`.
  - Opzioni ESLint: `overrideConfigFile: true`, `allowInlineConfig: false`, `ignore: false`, `lintText`.
  - Esporta `buildConfig(sonarjs, tsParser)` e `toFindings(path, messages)`. buildConfig restituisce un array di configurazioni flat:
    - tutte le regole RULES sono `warn` (`no-unused-vars` come `['warn', options]`);
    - nei file TEST_FILE le regole TEST_OFF sono `off`;
    - le regole OFF non sono mai `warn`;
    - `.js .mjs .jsx` sono moduli, `.cjs` commonjs, i file TS usano `tsParser` senza `project`;
    - `ecmaVersion` è `latest`.
  - `toFindings` mappa un messaggio `fatal` o con `ruleId` null su `ruleId: 'fatal'`.
  - Lo stdio del processo si avvia solo con `require.main === module`.
- `analyzers.cjs`:
  - `ANALYZERS` vale `[{ id: 'eslint', ... }]`.
  - `analyzerFor(relPath)` restituisce l'analizzatore per LINT_FILE, altrimenti `null`.

## Casi
- A5: buildConfig con un plugin e un parser finti produce warn uguali a RULES, nessuna regola OFF attiva, e TEST_OFF spente solo nei test.
- A6: `rulesSha256` cambia se cambia una regola, un'opzione o una versione di PINNED.
- A16: un errore di parsing diventa `fatal`.
- A18: test reale in `tests/eslint-runner.test.cjs`, con un nome che contiene `A18`. Lancia il runner con lo strumento installato su un testo che viola una regola nota e trova quella regola. È saltato con `skip` solo se `lint-tools check` fallisce: la condizione dello skip deve nominare lint o eslint nella stessa riga.

## Limiti
- I test A5, A6 e A16 non richiedono lo strumento installato.
- Non sono ammessi `skip`, `todo` né `only`, salvo l'eccezione di A18.
- Non toccare i file della fase 01 né quelli esclusi dal verify (`ub-quality.cjs`, `tests/ub-quality.test.cjs`, `install.cjs`, `.gitignore`, `previous-files.json`, routing). `ub-quality.cjs`, `tests/ub-quality.test.cjs`, `.gitignore` e `previous-files.json` sono output della fase 04: il verify di questa fase non li confronta con la base, li controlla il verify della fase 04.

## Criteri di accettazione
- `node --test tests/eslint-rules.test.cjs tests/eslint-runner.test.cjs tests/lint-tools.test.cjs` è verde.
- Il verify della fase passa. Se `lint-tools.cjs check` esce con 0, A18 deve risultare eseguita, con almeno un test superato e nessuno saltato.
- L'handoff contiene la riga Dryer e indica se A18 è stata eseguita. La ricevuta è valida con i due test.

## Criterio di arresto
Fermati quando il verify passa. Una regola del punto 3 assente nella versione fissata di sonarjs va segnalata con BLOCCATO, senza sostituirla.
