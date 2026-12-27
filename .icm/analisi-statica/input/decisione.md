# Decisione: analisi statica JavaScript e TypeScript (ESLint + eslint-plugin-sonarjs)

Risposta di decisione-opus del 27/12/2026 sulla decisione dell'utente dello stesso giorno, con le correzioni del coordinatore (E1-E6, in fondo, prevalgono). Misure di partenza: sonarjs recommended su 210 file di Caronte in 30 s.

## 1. File

PR A (strumento, scansione completa, elenco, solo avvisi):
- `tools/static-analysis/eslint/package.json` e `package-lock.json` (lockfile 3 con integrity): `eslint` 10.17.0, `eslint-plugin-sonarjs` 4.2.3, `@typescript-eslint/parser` 8.77.0, `typescript` 6.0.3. Sono un modello copiato nella cache, non dipendenze del repository.
- `tools/static-analysis/lint-tools.cjs`: `PINNED`, `toolsRoot(env, home)`, `install(opts) -> { dir, lockSha256 }`, `check(opts) -> { ok, dir, errors }`, `cli(argv, io, opts) -> exit`. Riusa `renameRetry` di formal-tools.cjs.
- `tools/static-analysis/eslint-rules.cjs`: `RULES` ({ id: { severity, options? } }), `OFF` e `TEST_OFF` (id: motivo), `TEST_FILE`, `LINT_FILE`, `rulesSha256()` (JSON canonico di RULES, TEST_OFF, PINNED).
- `tools/static-analysis/eslint-runner.cjs`, processo figlio: legge da stdin `{ toolsDir, root, files: [{ path, text }] }`, scrive `[{ path, ruleId, line, column, message }]`. Esporta `buildConfig(sonarjs, tsParser)`, pura.
- `tools/static-analysis/analyzers.cjs`: `ANALYZERS` (una voce: eslint), `analyzerFor(relPath)`. È il punto in cui entreranno Ruff e SpotBugs.
- `tools/static-analysis/lint.cjs`: `normalizeLine`, `fingerprint(findings, textsByPath)`, `listFiles(root, spawn)`, `runAnalyzer(root, files, opts) -> { status: 'ok' | 'non eseguito', reason?, findings }`, `scan(root, opts) -> { written, count }`, `checkFiles(root, files, opts) -> { status, findings, old, new }`, `cli` con `scan` e `check <file...>`.
- `tools/ub-quality/ub-quality.cjs`: passo lint dopo i tipi e prima di copertura, crapper, dryer, mutator. In A stampa gli avvisi e scrive il log; esito e ricevuta non cambiano.
- `.caronte/lint/eslint-baseline.json`: l'elenco di Caronte.

PR B (blocco nella ricevuta, avviso, comando di correzione):
- `lint.cjs`: `classify(current, base, exceptions) -> { new, old, fixed, excepted }`, `prune`, `groups(root, { max })`, `testsFor`, `noticeText`; comandi `prune`, `groups`, `notice`.
- `ub-quality.cjs` scrive la chiave `lint`; `quality-receipt.cjs` aggiunge `lintReasons` in `collectReasons` subito dopo `typecheckReasons`.
- `.claude/hooks/delegation-context.cjs`: riga di avviso. `.claude/skills/correggi-lint/SKILL.md`: comando `/correggi-lint`.
- `.caronte/lint/eslint-exceptions.json`: `[{ id, rule, path, reason }]`; prima voce light-path.cjs:178 (memoizzazione voluta).
- `.claude/routing/CONSEGNA.md`: riga sulla chiave `lint:` nei tentativi.

## 2. Installazione

- Cartella `~/.caronte/lint-tools/eslint-<primi 8 dello sha256 del lockfile>/`, sostituibile con `CARONTE_LINT_TOOLS`. Versione nuova, cartella nuova.
- install: copia i due file in `.<uuid>.part/`, `npm ci --ignore-scripts --no-audit --no-fund` (npm da `npm_execpath` se c'è, altrimenti `npm`, su Windows con shell e argomenti costanti), verifica le versioni, scrive `manifest.json` `{ version: 1, lockSha256, packages }`, rinomina. In errore toglie sempre la cartella `.part`.
- check: manifest presente, sha del lockfile uguale, versione di ogni pacchetto uguale a PINNED. Uscite: 0 ok, 1 errore, 2 uso (`uso: lint-tools.cjs install|check [--json]`).
- Messaggi: `analizzatore mancante: eslint; esegui node tools/static-analysis/lint-tools.cjs install`; `analizzatore alterato: eslint (atteso <p>@<v>, trovato <v>); esegui node tools/static-analysis/lint-tools.cjs install`; `npm non disponibile o installazione fallita (<codice>): esegui node tools/static-analysis/lint-tools.cjs install`.
- Strumento mancante: `non eseguito`, mai superato. In A `lint non eseguito: <messaggio>` e si prosegue; in B la ricevuta è rifiutata.

## 3. Configurazione

API ESLint con `overrideConfigFile: true`, `allowInlineConfig: false`, `ignore: false`, `lintText` per file. `.js .mjs .jsx` modulo, `.cjs` commonjs, `.ts .tsx .mts .cts` con il parser TypeScript senza `project`; `ecmaVersion: 'latest'`. In ESLint tutte le regole sono `warn`; la gravità è di Caronte. Elenco chiuso: una regola nuova entra solo con una PR che la misura.

- Alta (sonarjs): no-extra-arguments, no-element-overwrite, no-identical-expressions, no-all-duplicated-branches, no-unenclosed-multiline-block, updated-loop-counter, code-eval, no-delete-var.
- Media (sonarjs): super-linear-regex, no-control-regex, hashing, no-ignored-exceptions, block-scoped-var, no-floating-point-equality, publicly-writable-directories, no-clear-text-protocols; `no-unused-vars` di ESLint con `{ ignoreRestSiblings: true, argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }`.
- Bassa (sonarjs): no-nested-conditional, no-nested-template-literals, no-nested-assignment, void-use, single-char-in-character-classes, concise-regex, single-character-alternation, no-redundant-boolean.
- Spente: cognitive-complexity e regex-complexity (complessità: crapper), no-identical-functions e no-duplicate-string (duplicati: dryer), no-inverted-boolean-check (`!(x > 0)` è voluto per i valori non numerici), no-os-command-from-path e file-permissions (punti da rivedere, non difetti), sonarjs/no-unused-vars (la sostituisce quella di ESLint), assertions-in-tests (non riconosce gli aiuti con assert), explicit-test-skip (skip voluto se manca lo strumento).
- Test (`/(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/`): stesse regole, tranne publicly-writable-directories, no-clear-text-protocols, no-floating-point-equality.
- La configurazione ESLint del progetto non si legge e non si modifica; i commenti `eslint-disable` si ignorano. Il risultato deve essere riproducibile.
- File: `git ls-files` filtrati per estensione, senza `*.min.js`, `node_modules/`, `dist/`, `build/`, `coverage/`, `vendor/`.

## 4. Impronta ed elenco

- Impronta: primi 16 caratteri di `sha256("eslint\0" + regola + "\0" + percorso posix + "\0" + riga normalizzata + "\0" + k)`. Riga normalizzata: CRLF in LF, spazi agli estremi tolti, spazi interni ridotti a uno. `k`: ordinale tra problemi con stessa regola, percorso e riga normalizzata, per riga e colonna. Numero di riga e messaggio non entrano.
- Errore di lettura del file: regola `fatal`, gravità alta, id `fatal:<percorso>`.
- Elenco `{ version: 1, analyzer, tool, rulesSha256, files, entries: [{ id, rule, severity, path, line, message }] }`, ordinato per percorso, riga, regola; nessuna data; in Git; non distribuito.
- `scan` riscrive tutto: solo se il file manca o se cambiano versione o regole. `prune` (B) toglie le voci sparite e non ne aggiunge. La ricevuta non scrive mai l'elenco. Regole o versione diverse: elenco obsoleto, indica `lint.cjs scan`.

## 5. Nuovo o vecchio (B)

C = problemi del testo corrente, B = problemi del testo alla revisione base (`git show <base>:<file>`, vuoto se il file è nuovo) con lo stesso strumento, E = eccezioni motivate. `new = C \ B \ E` blocca; `old = C ∩ B` si registra; `fixed = B \ C` e `excepted = C ∩ E` si riportano. Il confronto è con la base e non con l'elenco: non dipende dalla freschezza dell'elenco e prende anche i problemi nati fuori dalle righe cambiate.

## 6. Avviso e comando (B)

- Avviso all'inizio della sessione: `Analisi statica: <N> problemi esistenti in <M> file (alta <A>, media <B>, bassa <C>), elenco in .caronte/lint/eslint-baseline.json. Per correggerli a piccoli gruppi, dai più gravi, con test e commit separati, lancia /correggi-lint. Se non lo lanci, si correggono quando uno sviluppo tocca quei file.` Si ripete solo se il numero cresce o cambiano le regole (`~/.caronte/lint-notice.json`). Elenco obsoleto: `Analisi statica: elenco generato con altre regole o versione; esegui node tools/static-analysis/lint.cjs scan.`
- `/correggi-lint`: `groups --max 5` (stessa gravità, stesso file, al massimo 5 voci, con i test che richiamano il file); ordine alta, media, bassa, poi file con più voci. Per ogni gruppo una delega (Sonnet per alta e media, Haiku per bassa), test mirati, `check`, `prune`, revisione, crapper e mutator, commit separato `lint(<gravità>): <percorso> - <n> problemi (<regole>)`. Arresto: elenco vuoto, 10 gruppi, stop dell'utente, 3 gruppi saltati di fila; un gruppo si salta dopo due correzioni fallite.

## 7. Ricevuta (B)

Ordine: tipi, lint, copertura, crapper, dryer, mutator. Chiave facoltativa `lint` in schema 2: `{ analyzer, tool, rulesSha256, command, exit, base, files, new, old, fixed, excepted, log, logSha256 }` oppure `{ skipped: 'strumento mancante' | 'nessun file JS/TS' }`. Il check non rilancia ESLint. Motivi:
- `lint mancante: rigenera la ricevuta`; `lint non valido: deve essere un oggetto`; `lint non eseguito: strumento mancante; esegui node tools/static-analysis/lint-tools.cjs install`; `lint.skipped non valido: <valore>`; `lint saltato ma il piano contiene file JS/TS: rigenera la ricevuta`; `lint non valido: servono analyzer, tool, rulesSha256, command, exit, base, files, new, old, excepted, log, logSha256`; `lint: regole o versione diverse da quelle attese: rigenera la ricevuta`; `lint: file del piano non analizzato: <percorso>`; `lint non eseguito su <percorso>: <messaggio>`; `lint: nuovo <regola> in <percorso>:<riga> (<id>)`; `lint: eccezione senza motivo valido: <id>` (motivo sotto 20 caratteri).
- Schema 1 e ricevute senza file JS/TS: invariate. Stop dopo due correzioni fallite con chiave `lint:<percorso>:<regola>`.

## 8. TLA+ e Z3

Non servono: nessuna concorrenza, differenze tra insiemi finiti di stringhe. Il rischio è empirico (falsi positivi, normalizzazione, doppioni) e lo coprono test, mutator e misure.

## 9. Casi

PR A: A1 check senza manifest; A2 versione diversa; A3 npm che fallisce, `.part` tolta; A4 install riuscito, sha nel manifest; A5 buildConfig = RULES, niente OFF, TEST_OFF nei test; A6 rulesSha256 cambia con regola, opzione, versione; A7 CRLF e spazi; A8 righe inserite sopra: id invariati; A9 due problemi uguali sulla stessa riga: id distinti; A10 riga modificata: id diverso; A11 percorso Windows: stesso id; A12 listFiles; A13 scan deterministica e ordinata; A14 strumento mancante; A15 timeout 120 s o uscita senza JSON: non eseguito; A16 fatal; A17 passo lint in ub-quality prima della copertura, esito e ricevuta invariati; A18 prova reale (saltata se lo strumento manca).

PR B: B1 problema nuovo su riga non cambiata: new; B2 problema spostato: old; B3 file nuovo: tutto new; B4 eccezione valida e motivo di 19 caratteri; B5 chiave assente con `.cjs` e con soli `.md`; B6 strumento mancante; B7 forma incompleta; B8 rulesSha256 diverso; B9 file non analizzato; B10 problema nuovo con percorso, riga, regola, id; B11 log alterato; B12 schema 1; B13 prune; B14 groups; B15 noticeText; B16 due fallimenti e PREMESSA.

Passaggio al blocco, tutte vere: scansione completa entro 60 s e 10 file con la base entro 5 s; su 30 problemi campione falsi positivi al massimo 10% e nessuna regola oltre 20%; nessun «nuovo» falso per l'impronta e mediana dei nuovi al massimo 2 per consegna; righe inserite in cima a 20 file, nessuna impronta cambia; nessun «non eseguito» spurio.

## 10. Fasi PR A

1. installazione (A1-A4): eslint/package*.json, lint-tools.cjs. 2. regole e runner (A5, A6, A16, A18): eslint-rules.cjs, eslint-runner.cjs, analyzers.cjs. 3. impronta e scansione (A7-A15): lint.cjs. 4. integrazione e misure (A17): ub-quality.cjs, documenti, elenco.

## Correzioni del coordinatore

- E1. Test in `tests/` alla radice, come tutto il repository: `lint-tools.test.cjs`, `eslint-rules.test.cjs`, `eslint-runner.test.cjs`, `lint.test.cjs`.
- E2. Problemi vecchi nel file toccato. L'utente ha confermato che senza il comando «si correggono quando i prossimi sviluppi toccano quei file». Quindi non sono facoltativi: il brief li elenca e il worker li corregge nella stessa fase, in un commit separato. Restano non bloccanti: se uno non rientra nel perimetro o rompe un test, l'handoff dice quale e perché.
- E3. La misura sulle consegne non aspetta dieci consegne nuove: si ripetono le ultime 10 PR di codice dalla storia di Git (file cambiati contro la loro base).
- E4. In A anche `scan` termina con il riepilogo e la frase dell'avviso, senza il comando che nasce in B.
- E5. La base della ricevuta è `base` in review.json, da confermare all'inizio di B.
- E6. In CI lo strumento non si installa in A; in B si decide con la durata misurata. La prova A18 va comunque eseguita in locale e riportata.
- E7. `lint-tools.cjs` non richiede `formal-tools.cjs`, che non è distribuito: ha una sua rinomina con pochi tentativi. In A il kit installato non riceve ancora `tools/static-analysis`: `ub-quality.cjs` prova a caricarlo e, se manca, scrive `lint non disponibile in questo progetto` e prosegue. La distribuzione (`install.cjs`, `kit-extra-assets`) è il primo passo della PR B, prima del blocco.
- E8. Confermate le scelte dell'architetto: `k` parte da 0, `files` è un numero, `tool` è `eslint@<versione>`, `rulesSha256(rules, testOff, pinned)`, `.gitignore` lascia passare solo `.caronte/lint/`, nessuna voce nell'elenco per i file nuovi della PR A.
- E9. Regole spente dopo la misura su Caronte (punto 9: oltre il 20% di falsi allarmi una regola si configura o si spegne con il motivo). `sonarjs/no-unenclosed-multiline-block`: 34 casi, tutti istruzioni volute sulla stessa riga (`if (x) y = 1; return y;`). `sonarjs/updated-loop-counter`: 4 casi, tutti lettori che avanzano apposta l'indice. `sonarjs/no-control-regex`: 2 casi, tutti controlli voluti sul carattere NUL o ESC. Passano da RULES a OFF, quindi 22 regole accese e 13 spente; sonarjs accese 21. Motivi in OFF: `Segnala istruzioni volute sulla stessa riga.`, `Segnala i lettori che avanzano apposta l'indice.`, `Segnala i controlli voluti sui caratteri di controllo.`
