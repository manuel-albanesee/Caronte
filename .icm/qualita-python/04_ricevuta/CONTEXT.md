# 04_ricevuta: ub-quality, quality-receipt e percorso leggero per pytest

Fase della catena `qualita-python-001`. Dipende da 01_modelli, 02_runner e 03_ruff. Fonte: `input/decisione.md` (prerequisiti, copertura, crapper, dryer, mutator, ricevuta) con `input/emendamenti.md` (E3 `lintPython`, E4 `--use-existing-coverage`, E10 test con pytest reale).

## Obiettivo

Rendere ub-quality e quality-receipt capaci di produrre e controllare una ricevuta per test pytest, e ammettere pytest e `.py` nel percorso leggero.

## Input

- `input/base.txt`, `input/decisione.md`, `input/emendamenti.md`.
- Gli handoff di 01_modelli, 02_runner e 03_ruff.
- `.claude/routing/runners.cjs`, `tools/static-analysis/analyzers.cjs`, `.claude/routing/lint-receipt.cjs`.
- I file da modificare e i test esistenti elencati sotto.

## Chi scrive cosa

- Il worker lavora in TDD. Scrive i file di questa fase e l'handoff `04_ricevuta/output/qualita-python-001/handoff.md`, con la riga Dryer e il log.
- L'orchestratore scrive quality.json, review.json e la ricevuta. Esegue crapper e mutator su `ub-quality.cjs`, `quality-receipt.cjs` e `policy.cjs` con i test mirati e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Da modificare:
  - `tools/ub-quality/ub-quality.cjs`
  - `.claude/routing/quality-receipt.cjs`
  - `.claude/routing/policy.cjs`
  - `.claude/routing/policy.json`
- Nuovi:
  - `tests/quality-receipt-python.test.cjs`
  - `tests/ub-quality-python.test.cjs`
- Adattabili se si rompono (FLOOR):
  - `tests/quality-receipt.test.cjs`, `quality-receipt-runners.test.cjs`, `quality-receipt-lint.test.cjs`
  - `tests/ub-quality.test.cjs`, `ub-quality-lint.test.cjs`, `ub-quality-select-ts.test.cjs`
  - `tests/light-path.test.cjs`, `policy.test.cjs`

## Firme e formati controllati dal verify

- `quality-receipt.cjs`:
  - `TEST_PATTERN` riconosce anche `conftest.py`, alla radice o in una cartella, oltre a `tests/test_calc.py`; non riconosce `src/calc.py`;
  - `DRY_EXT` contiene `.py`;
  - contiene il messaggio `ricevuta Python incompleta: mancano le versioni di Python o pytest; rigenera la ricevuta` e gestisce `lintPython`;
  - la ricevuta pytest registra `python:{interpreter,version,pytest,coverage}`.
- `policy.json` `lightPath.qualityRunners` è node, vitest, jest e pytest; `qualityExt` contiene `.py`. I valori predefiniti in `policy.cjs` contengono `'pytest'` e `'.py'` sulla riga di `qualityRunners` e di `qualityExt`.
- `ub-quality.cjs` esporta `pythonSources(files)`. Per `['pkg/b/c.py','calc.py','tests/test_a.py','pkg/a.py','conftest.py','lib/x_test.py']` dà `'calc,pkg'`: la prima cartella, o il modulo senza `.py` nella radice, solo per i non test; unici, ordinati, uniti da virgola. Lo stesso valore va in `--source` di coverage.
- `ub-quality.cjs` contiene questi testi esatti della decisione:
  - `interprete Python non trovato: crea .venv o rendi disponibile python3`
  - `pytest non trovato nell'interprete <py>: installalo nel progetto (Caronte non installa dipendenze)`
  - `copertura Python non disponibile: manca il modulo coverage nell'interprete <py>; installalo nel progetto (Caronte non installa dipendenze)`
  - `pytest: nessun test raccolto in <file> (exit 5): controlla nome del file e selettore`
  - `if (runner === 'pytest') return true;` come prima riga di mayRemap
  - il canary `__caronte_canary__.py`
  - `--use-existing-coverage` per crapper e mutator
  - `target/coverage/python/lcov.info`
  - `PYTHONDONTWRITEBYTECODE` (=1 per i figli Python)
  - `lintPython`
  - lo spawn dei prerequisiti `import sys,pytest,coverage;print(sys.version.split()[0],pytest.__version__,coverage.__version__)`
  - `executable(` (interprete da runners.cjs)
- Test: `node --test` sui due test nuovi e sugli otto adattabili passa.
- La ricevuta è valida con i test mirati `quality-receipt-python`, `ub-quality-python`, `quality-receipt`, `quality-receipt-lint`, `ub-quality-lint` e `policy`.

## Limiti

- Non toccare i file in KEEP del verify né i file delle fasi 01, 02 e 03.
- I test con pytest reale si saltano con un motivo che nomina python, pytest o coverage nella stessa riga, se l'interprete o coverage mancano (E10). Gli altri test usano un interprete finto in cartelle temporanee.
- Niente `tests/fixtures`. Nessun test lento.
- Se un test esistente si rompe, adattalo senza ridurre test o assert.
- Caronte non installa dipendenze Python.

## Criteri di accettazione

1. Una ricevuta pytest si produce e si controlla con copertura, crapper, dryer e mutator come per node.
2. Prerequisiti mancanti ed exit 5 danno i messaggi esatti.
3. Ricevuta incompleta rifiutata. Il percorso leggero ammette pytest e .py.
4. Handoff con riga Dryer, ricevuta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto.
