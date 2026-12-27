# 03_ruff: analisi statica Ruff

Fase della catena `qualita-python-001`. Dipende da 02_runner. Fonte: `input/decisione.md` (Ruff, lint-tools, regole) con `input/emendamenti.md`:

- E1: file `.caronte/lint/ruff-baseline.json` e `ruff-exceptions.json`;
- E2: nessuna MODE; Ruff blocca i problemi nuovi come ESLint; misura iniziale di 13 problemi in 6 file;
- E3: `quality.lintPython` con gli stessi 12 campi, letto anche da `attempts.cjs`;
- E6: percorsi del binario;
- E9: niente `tests/fixtures`;
- E10: comportamento in CI.

## Obiettivo

Ruff 0.16.9 come secondo analizzatore accanto a ESLint: installazione verificata con hash, regole, runner, registro per estensione, confronto, backlog, ricevuta e tentativi per due analizzatori, e misura iniziale.

## Input

- `input/base.txt`, `input/decisione.md`, `input/emendamenti.md`, `input/hashes.txt`, l'handoff di 02_runner.
- Come modello (da non modificare): `tools/static-analysis/eslint-rules.cjs`, `eslint-runner.cjs`.
- I file da modificare e i test esistenti elencati sotto.

## Chi scrive cosa

- Il worker lavora in TDD. Scrive i file di questa fase, misura la baseline con ruff installato da `lint-tools.cjs install ruff` e scrive l'handoff `03_ruff/output/qualita-python-001/handoff.md`, con la riga Dryer e il log.
- L'orchestratore scrive quality.json, review.json e la ricevuta. Esegue crapper e mutator sui file .cjs della fase con i test mirati e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Nuovi:
  - `tools/static-analysis/ruff-rules.cjs`
  - `tools/static-analysis/ruff-runner.cjs`
  - `tools/static-analysis/ruff/requirements.txt`
  - `.caronte/lint/ruff-baseline.json`
  - `tests/ruff-lint.test.cjs`
- Da modificare:
  - `tools/static-analysis/lint-tools.cjs`, `analyzers.cjs`, `lint.cjs`, `lint-compare.cjs`, `lint-backlog.cjs`
  - `.claude/routing/lint-receipt.cjs`, `.claude/routing/attempts.cjs`
- Adattabili se si rompono (FLOOR):
  - `tests/lint.test.cjs`, `lint-tools.test.cjs`, `lint-compare.test.cjs`, `lint-backlog.test.cjs`, `lint-receipt.test.cjs`
  - `tests/attempts.test.cjs`, `attempts-hook.test.cjs`, `eslint-runner.test.cjs`, `kit-static-analysis.test.cjs`
- Solo da eseguire, non output: `tests/attempts-hook.test.cjs`, `tests/eslint-runner.test.cjs` e `tests/kit-static-analysis.test.cjs` non sono cambiati rispetto alla base. Restano tra gli input, in TESTS e in FLOOR del verify, ma non tra gli output della fase: quality-receipt rifiuta un output .cjs senza righe cambiate. Se una modifica futura li tocca davvero, tornano output con una nuova delega all'architetto.
- `ruff-exceptions.json` si crea solo se serve; il verify non lo richiede.
- `install.cjs` non cambia: distribuisce già tutto `tools/static-analysis/` tranne node_modules, compresi i .txt.

## Firme e formati controllati dal verify

- `ruff-rules.cjs` esporta `RULES`, `OFF`, `TEST_OFF`, `LINT_FILE` (RegExp, vero per `.py`), `rulesSha256` (funzione), come `eslint-rules.cjs`. Le chiavi possono avere il prefisso `ruff/`. Codici con severity:
  - alta: F821 F811 F632 F701 F702 F706 B006 B023 S102 S307 S301 S506 S602
  - media: F401 F841 B904 B017 S110 S112 S113 S108 S310 S324 BLE001 PLW0603 RUF006
  - bassa: B007 B009 B010 E711 E712 E721 PLW2901 RUF015
- Sono 34 codici in tutto. `ruff/syntax-error` (alta) può stare in RULES e non si conta.
- `TEST_OFF` è S108, S113, S310.
- Motivi di OFF:
  - C901 e PLR0911/0912/0913/0915: «La complessità la misura crapper.»
  - S101: «assert è il modo di pytest.»
  - S105/S106/S107: «Falsi positivi sui nomi.»
  - Duplicati: «I duplicati li misura dryer.»
  - Famiglie di stile: «Stile e formattazione, fuori perimetro.»
- `ruff-runner.cjs` esporta `toFindings(filePath, messages)`. Per un messaggio Ruff `{code, message, location:{row,column}}` dà `{path, ruleId:'ruff/'+code, line, column, message}`; con `code` null dà `ruleId:'ruff/syntax-error'`.
- Il comando è `ruff check --isolated --no-cache --output-format json --select <codici> --ignore-noqa <file>`.
- `analyzers.cjs`:
  - `analyzerFor('pkg/a.py').id` è `ruff`;
  - `analyzerFor('src/a.cjs').id` è `eslint`;
  - `analyzerFor('README.md')` è null;
  - nomina `.caronte/lint/ruff-baseline.json` e `.caronte/lint/ruff-exceptions.json`.
- `ruff/requirements.txt`: `ruff==0.16.9` con le sette righe `--hash=sha256:` di `input/hashes.txt`.
- `lint-tools.cjs`:
  - installa con `pip --require-hashes --no-deps --only-binary=:all: --no-compile --target`, nella cartella `ruff-<sha8>`, con manifest `{version:1,reqSha256,ruff,binSha256}`;
  - cerca il binario in `bin/ruff`, o su Windows in `bin/ruff.exe` e `Scripts/ruff.exe`;
  - CLI `install|check [eslint|ruff]`;
  - messaggi esatti:
    - `analizzatore mancante: ruff; esegui node tools/static-analysis/lint-tools.cjs install ruff`
    - `analizzatore alterato: ruff (atteso 0.16.9, trovato <v>); esegui node tools/static-analysis/lint-tools.cjs install ruff`
    - `pip non disponibile o installazione fallita (<codice>)`
- `lint-receipt.cjs` e `attempts.cjs` gestiscono `lintPython`.
- `.caronte/lint/ruff-baseline.json` ha:
  - `version` 1, `analyzer` `ruff` e `tool` con 0.16.9;
  - 13 voci in 6 file .py distinti, tutti presenti alla base, con `rule` `ruff/...` e severity alta, media o bassa.
- Test: `node --test` su `tests/ruff-lint.test.cjs`, `tests/eslint-rules.test.cjs` e i test adattabili passa.
- La ricevuta è valida con i test mirati `ruff-lint`, `lint-tools`, `lint`, `lint-compare`, `lint-backlog`, `lint-receipt` e `attempts`.

## Limiti

- Non toccare:
  - i file in KEEP del verify, in particolare `.caronte/lint/eslint-baseline.json`, `eslint-exceptions.json`, `eslint-rules.cjs`, `eslint-runner.cjs`, `install.cjs`, `package.json`, `CLAUDE.md`;
  - i file di 02_runner;
  - i 7 file .py del repository.
- Niente `tests/fixtures` (E9): i file Python di prova si creano in cartelle temporanee.
- I test che richiedono ruff reale si saltano con un motivo che nomina ruff o pip nella stessa riga, se ruff non è installato. Nessun test lento.
- Se un test esistente si rompe, adattalo senza ridurre test o assert.
- Se la misura reale con ruff 0.16.9 non dà 13 problemi in 6 file, non forzarla: restituisci BLOCCATO con l'elenco misurato.

## Criteri di accettazione

1. Ruff si installa solo da wheel con hash verificati e un binario alterato si rileva.
2. Il lint blocca solo i problemi Ruff nuovi rispetto a ruff-baseline.json, come per ESLint.
3. Ricevuta, backlog e tentativi trattano i due analizzatori separatamente.
4. Handoff con riga Dryer, ricevuta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto, oppure con BLOCCATO se pip o la misura iniziale non tornano.
