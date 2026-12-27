# Decisione: qualità e analisi statica per Python

Testo di decisione-opus, riportato dal coordinatore. Leggere anche `emendamenti.md`: dove differisce, vale quello.

## 1. Runner
- Solo pytest: esegue anche `unittest.TestCase`, e delivery lo ha già.
- testCommand canonico su ogni sistema: `python -m pytest -p no:cacheprovider <file...>`. In lettura si accetta anche `python3`, riportato a `python`. Nessun token `-` dopo il prefisso.
- `pythonFor(root, platform)`: `.venv/bin/python`, `venv/bin/python`, `.venv/Scripts/python.exe`, `venv/Scripts/python.exe`; altrimenti `python3` (posix) o `python` (win32).
- Copertura, due comandi: `<py> -m coverage run --data-file=<tmp>/.coverage --source=<top dei sorgenti> -m pytest -p no:cacheprovider <test>` e `<py> -m coverage lcov --data-file=<tmp>/.coverage -o target/coverage/python/lcov.info`; poi `normalizeLcovFile`. La cartella `target/coverage/python/` si toglie alla fine se l'ha creata il run. `--source` come `python_sources` di crapper: per ogni sorgente non di test, prima cartella del percorso, oppure nome del modulo senza `.py` se sta nella radice; unici, ordinati, separati da virgola.
- Prerequisiti e versioni con un solo spawn: `<py> -c "import sys,pytest,coverage;print(sys.version.split()[0],pytest.__version__,coverage.__version__)"`. Se fallisce ci si ferma prima di crapper (exit 2). Messaggi esatti:
  - `interprete Python non trovato: crea .venv o rendi disponibile python3`
  - `pytest non trovato nell'interprete <py>: installalo nel progetto (Caronte non installa dipendenze)`
  - `copertura Python non disponibile: manca il modulo coverage nell'interprete <py>; installalo nel progetto (Caronte non installa dipendenze)`
- Figli Python con `PYTHONDONTWRITEBYTECODE=1`.

## 2. runners.cjs
- Campo facoltativo `exec` nelle voci e funzione `executable(runner, root, platform = process.platform)`: `exec(root, platform)` oppure `process.execPath`.
- Voce `pytest: { format, run, coverage, prereqs, pkg: null, exec: pythonFor }`; `pytestRun(tests)` = `['-m','pytest','-p','no:cacheprovider',...tests]`; `pytestCoverage` restituisce `{ run, lcov }`. In `rules.cjs`: prefix `['python','-m','pytest','-p','no:cacheprovider']`, bin e pkg null. `parsePytest` in PARSERS.
- bail-runner, ub-quality e quality-receipt lanciano `runners.executable(runner, root)` invece di `process.execPath`. Per node, vitest e jest tutto resta identico.
- `generateLcov`: ramo separato per pytest, che controlla che l'lcov esista e non sia vuoto. `runnerVersion` restituisce null per pytest.

## 3. bail-runner
- Un file alla volta, stop al primo fallimento. Exit 5 (nessun test raccolto) è un errore; messaggio di ub-quality: `pytest: nessun test raccolto in <file> (exit 5): controlla nome del file e selettore`.

## 4. Scelta dei test
- Con pytest si tengono sempre tutti i test del piano: `conftest.py`, plugin, `pythonpath`, `importlib`, `mock.patch("a.b")` rendono debole ogni prova di irrilevanza. In `mayRemap`, prima riga: `if (runner === 'pytest') return true;`.

## 5. Tipi
- Nessun controllo dei tipi per Python.

## 6. crapper, dryer, mutator
- TEST_PATTERN aggiunge `conftest.py`.
- dryer: canarino per famiglia (`__caronte_canary__.ts`, `__caronte_canary__.py`), stessa funzione tradotta in Python, nessun suffisso di copia per `.py`; una copia vale solo se compare la coppia canarino e soggetto. `.py` entra in `DRY_EXT`.
- mutator: `--use-existing-coverage --test-command "<py> -m pytest -p no:cacheprovider <test>"` oppure bail-runner con `--runner=pytest`.

## 7. Ricevuta
- Solo per pytest: `python: { interpreter, version, pytest, coverage }`, interprete relativo alla radice se sta nel progetto. L'impronta comprende `python` solo se presente, quindi le altre ricevute restano uguali.
- Senza `python.version` o `python.pytest`: `ricevuta Python incompleta: mancano le versioni di Python o pytest; rigenera la ricevuta`.

## 8. Percorso leggero
- `qualityRunners` e `qualityExt` (policy.cjs, policy.json) aggiungono `pytest` e `.py`.

## 9. Ruff
- Codici espliciti, mai famiglie intere.
  - alta: F821, F811, F632, F701, F702, F706, B006, B023, S102, S307, S301, S506, S602
  - media: F401, F841, B904, B017, S110, S112, S113, S108, S310, S324, BLE001, PLW0603, RUF006
  - bassa: B007, B009, B010, E711, E712, E721, PLW2901, RUF015
- Spenti nei test: S108, S113, S310, filtrati da Caronte dopo l'esecuzione.
- OFF con motivo: C901, PLR0911, PLR0912, PLR0913, PLR0915 «La complessità la misura crapper.»; duplicati «I duplicati li misura dryer.»; E1-E5, W, I, D, N, UP, ANN, COM, Q, SIM «Stile e formattazione, fuori perimetro.»; S101 «assert è il modo di pytest.»; S105, S106, S107 «Falsi positivi sui nomi.»
- Comando: `ruff check --isolated --no-cache --output-format json --select <codici> <file>`. Voce: `ruleId = 'ruff/' + code`; `code` null = `ruff/syntax-error`, alta. Gli avvisi `noqa` del progetto non devono nascondere problemi (`--ignore-noqa`).
- `tools/static-analysis/ruff-rules.cjs` (nuovo) sul modello di eslint-rules.cjs.
- `lint-tools.cjs`: tabella con due strumenti, eslint (npm, invariato) e ruff (pip, `tools/static-analysis/ruff/requirements.txt` con hash). Installazione: `<py> -m pip install --require-hashes --no-deps --only-binary=:all: --no-compile --target <part> -r requirements.txt`. Cartella `~/.caronte/lint-tools/ruff-<sha8 dei requirements>`, manifest `{version:1, reqSha256, ruff, binSha256}`. check: versione stampata e sha del binario. CLI `install|check [eslint|ruff]`; senza nome, entrambi per install, e per check come oggi più ruff. Messaggi:
  - `analizzatore mancante: ruff; esegui node tools/static-analysis/lint-tools.cjs install ruff`
  - `analizzatore alterato: ruff (atteso 0.16.9, trovato <v>); esegui node tools/static-analysis/lint-tools.cjs install ruff`
  - `pip non disponibile o installazione fallita (<codice>)`
- Il registro `analyzers.cjs` contiene ciò che varia (id, file, regole, versione, elenco, eccezioni, funzione che esegue); lint, lint-compare, lint-backlog e lint-receipt leggono da lì senza duplicare. Un progetto senza file .py non richiede ruff; uno senza JS/TS non richiede ESLint.
- L'avviso di inizio sessione somma i due elenchi; `groups` e `prune` li trattano entrambi.

## 10. Modelli formali
- T01 TLA+: due installazioni concorrenti (part, rename) e un check. Invariante: check ok implica cartella completa e manifest coerente. Mutanti: manifest scritto prima di pip; rm dopo rename; validazione saltata. Meno di 10 s.
- T02 Z3: esito su exit in {0,1,2,5,null}, lcov vuoto o no, problema nuovo, vecchio, eccezione. Proprietà: si blocca se e solo se c'è un problema nuovo senza eccezione; ricevuta accettata implica exit 0 e lcov non vuoto; ogni problema sta in un solo insieme. Mutanti: exit 5 come successo; eccezione che copre anche altri nuovi; strumento mancante come «nessun problema». Meno di 1 s.
- Non servono per scelta dei test e insieme delle regole.

## 11. Casi di prova
Finti: 1 parse con python e python3; 2 format di node, vitest, jest invariato; 3 `executable('pytest')` nei quattro casi; 4 `executable('node')`; 5 bail-runner exit 5; 6 tutti i test tenuti; 7 import di coverage o pytest fallito: messaggio e crapper non lanciato; 8 TEST_PATTERN; 9 ricevuta senza versioni rifiutata, ricevuta node invariata; 10 percorso leggero; 11 regole disgiunte; 12 lettura dell'uscita di Ruff; 13 problema nuovo blocca, vecchio ed eccezione no; 14 lint-tools ruff mancante, alterato, pip fallito; 15 progetto misto JS e Python.
Reali: R1 progetto con `calc.py`, test e pyproject: ricevuta completa e `git status` pulito; R2 assert tolto: un mutante sopravvive; R3 funzioni gemelle trovate da dryer; R4 `import os` inutile: F401 nuovo, blocca; R5 nessun test raccolto: rifiuto.

## 12. Fasi
- F1 `01_modelli`: suite formale. F2 `02_runner`: rules.cjs, runners.cjs, bail-runner.cjs. F3 `03_ricevuta`: ub-quality.cjs (copertura, dryer, versioni, scelta dei test, passo lint per linguaggio), quality-receipt.cjs, policy. F4 `04_ruff`: tools/static-analysis, lint-receipt.cjs, attempts.cjs. F5 `05_integrazione`: CI, documenti, skill, previous-files, confronto-formale.
- Ordine: 01, 02, 04, 03, 05 (la 03 usa la voce lintPython della 04). Nessun file di codice in due fasi.
