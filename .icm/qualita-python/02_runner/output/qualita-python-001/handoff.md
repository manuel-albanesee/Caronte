# Handoff 02_runner (qualita-python-001)

Dryer: 0 coppie toccate, 0 motivate, 141 non toccate, log 0fdcd7a1a72c

## Log di azioni e motivi
- rules.cjs: voce `pytest` (prefix canonico `python`, bin e pkg null). Motivo: grammatica della decisione.
- runners.cjs: parser per primo token (`node`, `python`, `python3`) invece del solo `node`; `python3` letto come `python`. Aggiunti pytestRun, pytestCoverage (`{run, lcov}`, dataFile passato), pythonSources, pythonFor, executable, prereqs vuoti. Motivo: contratto della fase.
- bail-runner.cjs: spawn con `executable(runner, cwd)`, percorso con `/` risolto con path.resolve, `PYTHONDONTWRITEBYTECODE=1` solo per pytest. Motivo: interprete del progetto.
- tests/ub-runners.test.cjs: aggiornato l'elenco RUNNER_NAMES (nessun assert tolto).
- tests/ub-runners-python.test.cjs: nuovo, spawn iniettato, nessun Python richiesto.
