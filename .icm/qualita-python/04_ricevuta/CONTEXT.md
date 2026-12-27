# 04_ricevuta: ub-quality e quality-receipt per pytest

Fase della catena `qualita-python-001`. Dipende da 01_modelli, 02_runner e 03_ruff. Fonte: `input/decisione.md` (prerequisiti, copertura, crapper, dryer, mutator, ricevuta) con `input/emendamenti.md` (E3 `lintPython`, E4 `--use-existing-coverage`, E10 test con pytest reale).

## Obiettivo

Rendere ub-quality e quality-receipt capaci di produrre e controllare una ricevuta per test pytest. Le modifiche del percorso leggero (pytest e `.py` in `policy.cjs` e `policy.json`) hanno ricevuta in 05_integrazione: qui sono solo input.

## Input

- `input/base.txt`, `input/decisione.md`, `input/emendamenti.md`.
- Gli handoff di 01_modelli, 02_runner e 03_ruff.
- `.claude/routing/runners.cjs`, `tools/static-analysis/analyzers.cjs`, `.claude/routing/lint-receipt.cjs`.
- I file da modificare e i test esistenti elencati sotto.
- `.claude/routing/policy.cjs`, `.claude/routing/policy.json` e `tests/policy.test.cjs`: input, non output (vedi «Policy spostate in 05»).

## Chi scrive cosa

- Il worker lavora in TDD. Scrive i file di questa fase e l'handoff `04_ricevuta/output/qualita-python-001/handoff.md`, con la riga Dryer e il log.
- L'orchestratore scrive quality.json, review.json e la ricevuta. Esegue crapper e mutator su `ub-quality.cjs` e `quality-receipt.cjs` con i test mirati e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Da modificare:
  - `tools/ub-quality/ub-quality.cjs`
  - `.claude/routing/quality-receipt.cjs`
- Nuovi:
  - `tests/quality-receipt-python.test.cjs`
  - `tests/ub-quality-python.test.cjs`
- Adattabili se si rompono (FLOOR):
  - `tests/quality-receipt.test.cjs`, `quality-receipt-runners.test.cjs`, `quality-receipt-lint.test.cjs`
  - `tests/ub-quality.test.cjs`, `ub-quality-lint.test.cjs`, `ub-quality-select-ts.test.cjs`
  - `tests/light-path.test.cjs`
- Solo da eseguire, input: `tests/policy.test.cjs` (output di 05_integrazione, resta tra i test mirati).
- Solo da eseguire, non output: `tests/quality-receipt-lint.test.cjs`, `ub-quality-lint.test.cjs` e `ub-quality-select-ts.test.cjs` non sono cambiati rispetto alla base. Restano tra gli input, in TESTS e in FLOOR del verify, ma non tra gli output della fase: quality-receipt rifiuta un output .cjs senza righe cambiate. Sono output, se modificati, `tests/quality-receipt-runners.test.cjs` e `tests/light-path.test.cjs`.
- Output modificato: `tests/quality-receipt.test.cjs`, perché alcune sue attese su Python non sono più vere dopo questa fase. È tra gli output della fase e resta tra gli input, in RT, in TESTS e in FLOOR del verify: test( e righe con assert. non possono scendere rispetto alla base, e deve avere righe cambiate, perché quality-receipt rifiuta un output .cjs senza righe cambiate.
- Output modificato: `tests/ub-quality.test.cjs` (test DR4 e DR10 aggiornati per Python). È tra gli output della fase e tra i test mirati della ricevuta (RT); resta in TESTS e in FLOOR, quindi test( e righe con assert. non possono scendere rispetto alla base.

## Policy spostate in 05

`.claude/routing/policy.cjs`, `.claude/routing/policy.json` e `tests/policy.test.cjs` sono già modificati nel worktree, ma non sono output di questa fase: il loro controllo di contenuto, la loro quality-receipt e il loro mutator stanno in 05_integrazione. Motivo: in `policy.cjs` cambiano solo due costanti fuori dalle funzioni, quindi il mutator misura tutto il file (420 punti); con i test mirati di questa fase (oltre dieci minuti a giro) la misura durerebbe ore, con il solo `tests/policy.test.cjs` (12 secondi) dura minuti e prova la stessa logica.

- Qui restano input; `tests/policy.test.cjs` resta in TESTS, in FLOOR e in RT, nella stessa posizione: i test mirati della ricevuta non cambiano, perché la memoria delle misure già fatte vale solo con lo stesso comando.
- quality.json e review.json di questa fase non devono elencare i tre file: quality-receipt considera solo gli output della fase. Se sono stati scritti con i file di policy, l'orchestratore li rigenera.
- Dopo il check di questa fase i tre file non si toccano più: una modifica renderebbe obsoleta questa ricevuta e richiederebbe un nuovo check di 04 prima di 05.

## Firme e formati controllati dal verify

- `quality-receipt.cjs`:
  - `TEST_PATTERN` riconosce anche `conftest.py`, alla radice o in una cartella, oltre a `tests/test_calc.py`; non riconosce `src/calc.py`;
  - `DRY_EXT` contiene `.py`;
  - contiene il messaggio `ricevuta Python incompleta: mancano le versioni di Python o pytest; rigenera la ricevuta` e gestisce `lintPython`;
  - la ricevuta pytest registra `python:{interpreter,version,pytest,coverage}`.
- `ub-quality.cjs` esporta `pythonSources(files)`. Per `['pkg/b/c.py','calc.py','tests/test_a.py','pkg/a.py','conftest.py','lib/x_test.py']` dà `'calc,pkg'`: la prima cartella, o il modulo senza `.py` nella radice, solo per i non test; unici, ordinati, uniti da virgola. Lo stesso valore va in `--source` di coverage.
- `ub-quality.cjs` esporta `probeFailure(py, res)`. Con stderr `No module named 'pytest'` dà `pytest non trovato nell'interprete <py>: installalo nel progetto (Caronte non installa dipendenze)`; con `No module named 'coverage'` dà `copertura Python non disponibile: manca il modulo coverage nell'interprete <py>; installalo nel progetto (Caronte non installa dipendenze)`; con `res.error` dà `interprete Python non trovato: crea .venv o rendi disponibile python3`. Il verify controlla il valore restituito, perché la coda comune dei messaggi sta in una costante.
- `ub-quality.cjs` esporta `lcovPath(root, runner)`: per `pytest` è `<root>/target/coverage/python/lcov.info`, per gli altri runner `<root>/coverage/lcov.info`. Il verify controlla il valore restituito, perché il percorso si compone da segmenti.
- `ub-quality.cjs` contiene questi testi esatti della decisione:
  - `interprete Python non trovato: crea .venv o rendi disponibile python3`
  - `pytest non trovato nell'interprete ` e `copertura Python non disponibile: manca il modulo coverage nell'interprete ` (messaggi completi controllati con `probeFailure`)
  - `pytest: nessun test raccolto in <file> (exit 5): controlla nome del file e selettore`
  - `if (runner === 'pytest') return true;` come prima riga di mayRemap
  - il canary `__caronte_canary__.py`
  - `--use-existing-coverage` per crapper e mutator
  - `PYTHONDONTWRITEBYTECODE` (=1 per i figli Python)
  - `lintPython`
  - lo spawn dei prerequisiti `import sys,pytest,coverage;print(sys.version.split()[0],pytest.__version__,coverage.__version__)`
  - `executable(` (interprete da runners.cjs)
- Test: `node --test` sui due test nuovi e sugli otto adattabili passa.
- La ricevuta è valida con i test mirati `quality-receipt-python`, `ub-quality-python`, `quality-receipt`, `quality-receipt-lint`, `ub-quality`, `ub-quality-lint` e `policy`.

## Limiti

- Non toccare i file in KEEP del verify né i file delle fasi 01, 02 e 03.
- I test con pytest reale si saltano con un motivo che nomina python, pytest o coverage nella stessa riga, se l'interprete o coverage mancano (E10). Gli altri test usano un interprete finto in cartelle temporanee.
- Niente `tests/fixtures`. Nessun test lento.
- Se un test esistente si rompe, adattalo senza ridurre test o assert.
- Caronte non installa dipendenze Python.
- Non modificare `.claude/routing/policy.cjs`, `.claude/routing/policy.json` né `tests/policy.test.cjs`: le loro modifiche sono già nel worktree e appartengono a 05_integrazione. Se un test di questa fase richiede di cambiarli, restituisci BLOCCATO.

## Criteri di accettazione

1. Una ricevuta pytest si produce e si controlla con copertura, crapper, dryer e mutator come per node.
2. Prerequisiti mancanti ed exit 5 danno i messaggi esatti.
3. Ricevuta incompleta rifiutata.
4. Handoff con riga Dryer, ricevuta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto.
