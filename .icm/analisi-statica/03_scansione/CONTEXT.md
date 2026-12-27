# 03_scansione — impronta, elenco dei file, runner protetto e scansione

Run `analisi-statica-001`, base in `../input/base.txt`. Precondizione: la fase 02 è valida. Decisione: `../input/decisione.md`, punti 1, 3 (file), 4 e 10 (fase 3), casi A7-A15 del punto 9 e correzione E4. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Dare a ogni problema un'impronta stabile anche quando si aggiungono righe, si cambiano gli a capo o si usano percorsi Windows. Il runner va eseguito in modo protetto, con timeout ed esito `non eseguito`, e la scansione completa deve produrre un elenco deterministico e ordinato.

## Input
- `../input/base.txt`, `../input/decisione.md`, `../02_regole_runner/output/analisi-statica-001/handoff.md`
- dalla root, in sola lettura: `tools/static-analysis/lint-tools.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/analyzers.cjs`

## Chi scrive cosa
- Il worker scrive il codice, il test e l'handoff `output/analisi-statica-001/handoff.md`, con la riga Dryer.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta (`--tests tests/lint.test.cjs`), lancia crapper e mutator ed esegue `check`.

## File esatti (dalla root)
- `tools/static-analysis/lint.cjs` (nuovo), `tests/lint.test.cjs` (nuovo)

## Firme di `lint.cjs`
- `normalizeLine(s)` converte CRLF in LF, applica trim e riduce gli spazi interni a uno solo.
- `fingerprint(findings, textsByPath)`:
  - Converte il percorso in posix e cerca il testo in `textsByPath[posix]`.
  - L'id è `sha256('eslint\0' + regola + '\0' + percorso + '\0' + riga normalizzata + '\0' + k).slice(0, 16)`. k parte da 0 ed è l'ordinale tra i problemi con stessa regola, percorso e riga normalizzata, in ordine di riga e poi di colonna.
  - Restituisce voci `{ id, rule, severity, path, line, message }` ordinate per percorso, riga e regola (ordine per unità di codice).
  - Per `fatal`: id `fatal:<path>`, severity `alta`.
- `listFiles(root, spawn)`:
  - Usa `spawn('git', ['ls-files', '-z', ...], { cwd: root, encoding: 'utf8' })`, con separatori NUL.
  - Filtra con LINT_FILE ed esclude `*.min.js`, `node_modules/`, `dist/`, `build/`, `coverage/` e `vendor/`.
  - Restituisce i percorsi ordinati.
- `runAnalyzer(root, files, opts)`, con opts `{ env, home, spawn = spawnSync, check = lintTools.check, timeoutMs = 120000 }`:
  - Se `check` non è ok restituisce `non eseguito` con il messaggio e non chiama spawn.
  - Altrimenti lancia `spawn(process.execPath, [runner], { input: JSON, encoding: 'utf8', timeout: timeoutMs })` con `{ toolsDir: check().dir, root, files }`.
  - Un file illeggibile non viene inviato e diventa una voce `fatal`.
  - Un timeout, un'uscita diversa da 0 o uno stdout non JSON danno `non eseguito` con un motivo.
  - Restituisce `{ status, reason?, findings }`, con i findings già passati per `fingerprint`.
- `scan(root, opts)`:
  - Scrive `root/.caronte/lint/eslint-baseline.json` come `{ version: 1, analyzer: 'eslint', tool: 'eslint@' + PINNED.eslint, rulesSha256, files: <numero intero di file analizzati>, entries }`, senza date.
  - Riscrive l'elenco solo se il file manca o se sono cambiati la versione o `rulesSha256`.
  - Restituisce `{ written, count }`, dove count è il numero di voci.
- `checkFiles(root, files, opts)` restituisce `{ status, findings, old, new }` confrontando gli id con l'elenco.
- `cli(argv, io, opts)`:
  - `scan` stampa un riepilogo e la frase di avviso (E4) ed esce con 1 senza scrivere nulla se lo strumento manca.
  - `check <file...>` stampa i nuovi problemi.
  - Un uso errato stampa `uso: lint.cjs scan|check <file...>` ed esce con 2.
  - Si avvia solo con `require.main === module`.

## Casi
- A7: CRLF e spazi.
- A8: righe inserite sopra lasciano gli id invariati.
- A9: due problemi uguali sulla stessa riga hanno id distinti.
- A10: una riga modificata cambia l'id.
- A11: un percorso Windows dà lo stesso id.
- A12: listFiles.
- A13: la scansione ripetuta è deterministica e ordinata, e la seconda restituisce `written: false`.
- A14: con lo strumento mancante l'esito è `non eseguito` senza spawn.
- A15: un timeout di 120 s o un'uscita senza JSON danno `non eseguito`.

## Limiti
- I test usano `spawn` e `check` finti e cartelle temporanee. Non richiedono lo strumento.
- Non sono ammessi `skip`, `todo` né `only`, salvo uno `skip` con una condizione su lint o eslint nella stessa riga.
- Non modificare i file delle fasi 01-02. Se serve, restituisci BLOCCATO.

## Criteri di accettazione
- `node --test tests/lint.test.cjs tests/eslint-rules.test.cjs tests/eslint-runner.test.cjs tests/lint-tools.test.cjs` è verde.
- Il verify della fase passa, perché riproduce A7-A15 con dati propri.
- L'handoff contiene la riga Dryer. La ricevuta è valida con `tests/lint.test.cjs`.

## Criterio di arresto
Fermati quando il verify passa.
