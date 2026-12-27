# 02_runner: runner pytest e interprete Python

Fase della catena `qualita-python-001`. Fonte: `input/decisione.md` (runner, testCommand, pythonFor, executable) con `input/emendamenti.md` (E11: `python` è solo il nome canonico).

## Obiettivo

Aggiungere il runner `pytest` alla grammatica dei comandi di test e rendere il bail-runner capace di lanciare l'interprete Python del progetto.

## Input

`input/base.txt`, `input/decisione.md`, `input/emendamenti.md`, `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `02_runner/output/qualita-python-001/handoff.md`, con la riga Dryer e il log.
- L'orchestratore scrive quality.json, review.json e la ricevuta. Esegue crapper e mutator su `rules.cjs`, `runners.cjs` e `bail-runner.cjs` con i test mirati e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Da modificare: `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `tools/ub-quality/bail-runner.cjs`.
- Nuovo: `tests/ub-runners-python.test.cjs`.
- Adattabili se si rompono (FLOOR: test e assert non calano): `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`.

## Firme e formati controllati dal verify

- `RUNNERS.pytest` ha `prefix` `['python','-m','pytest','-p','no:cacheprovider']`, `bin` null e `pkg` null. `RUNNER_NAMES` contiene `pytest`.
- `parseTestCommand`:
  - `'python -m pytest -p no:cacheprovider t/test_a.py'` dà `{runner:'pytest',tests:['t/test_a.py']}`;
  - con `python3` dà lo stesso runner e gli stessi test;
  - un token che inizia con `-` dopo il prefisso dà `null`.
- `formatTestCommand('pytest',['t/test_a.py'])` dà `'python -m pytest -p no:cacheprovider t/test_a.py'` (forma canonica `python`, anche dopo il parse di `python3`).
- `runArgs('pytest',['t/test_a.py'])` dà `['-m','pytest','-p','no:cacheprovider','t/test_a.py']`.
- `bailCommand('pytest',tests)` finisce con `--runner=pytest` seguito dai test.
- `runnerVersion(root,'pytest')` dà `null`.
- `executable(runner, root, platform = process.platform)` è esportata:
  - per `pytest` cerca in ordine `.venv/bin/python`, `venv/bin/python`, `.venv/Scripts/python.exe`, `venv/Scripts/python.exe`; senza venv dà `python3` su posix e `python` su win32;
  - il percorso trovato può essere relativo o `path.join(root, rel)`;
  - per node, vitest e jest dà `process.execPath`.
- format, runArgs, parse e bailCommand di node, vitest e jest restano identici alla base (valori registrati nel verify).
- `bail-runner.cjs` lancia il figlio con `executable(...)`.
- `node --test tests/ub-runners-python.test.cjs tests/ub-runners.test.cjs tests/ub-runners-grammar.test.cjs` passa.
- Ricevuta valida con i test mirati della fase.

## Limiti

- Non toccare i file in KEEP del verify (tra cui `delivery.cjs`, `icm.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`).
- Prerequisiti Python, copertura e ricevuta sono di 04_ricevuta, non di questa fase.
- I test non richiedono Python installato: usano cartelle temporanee e il parametro `platform`.
- Nessuno skip, salvo uno motivato con python, pytest, coverage o win32 nella stessa riga. Nessun test lento.

## Criteri di accettazione

1. pytest è un runner riconosciuto con la grammatica esatta della decisione.
2. L'interprete si sceglie in modo deterministico e testato per posix e win32.
3. I runner esistenti non cambiano comportamento.
4. Handoff con riga Dryer, ricevuta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto.
