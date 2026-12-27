# 01_modelli: suite formale py-quality (T01 TLA+, T02 Z3)

Fase della catena `qualita-python-001`. Fonte: `input/decisione.md` con le correzioni di `input/emendamenti.md` (E8 per la struttura). La numerazione di decisione.md §12 non vale: valgono i nomi di fase di questo manifest.

## Obiettivo

Aggiungere la suite formale `py-quality`, sul modello di `formal/suites/ts-quality.json` e `formal/ts-quality/`:

- T01 (TLA+, TLC): installazione concorrente di ruff (`lint-tools.cjs install ruff`, cartella `ruff-<sha8>`, manifest `{version:1,reqSha256,ruff,binSha256}` scritto dopo il binario, rename atomico) mentre un `check` legge. Proprietà di sicurezza: un check non accetta mai un binario parziale o un manifest che non corrisponde al binario. Tre mutanti (per esempio manifest scritto prima del binario, assenza di rename, check che ignora binSha256), ciascuno violato da TLC. TLC sotto 10 s.
- T02 (Z3): verdetto del lint con due analizzatori (solo problemi nuovi bloccano, baseline e eccezioni per analizzatore) e della ricevuta pytest (lcov presente, exit 5 rifiutato, versioni Python e pytest obbligatorie). Tre mutanti, ciascuno con una query che lo viola. Z3 sotto 1 s.

## Input

- `input/base.txt`, `input/decisione.md`, `input/emendamenti.md`.
- Modello: `formal/gate.cjs`, `formal/suites/ts-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/ts-quality/tla/QualityReceipt.tla`, `formal/lib/judge.cjs`, `formal/z3/smt.cjs`, `tests/formal-ts-quality.test.cjs`.

## Chi scrive cosa

- Il worker scrive i file di questa fase e l'handoff `01_modelli/output/qualita-python-001/handoff.md`, con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>` e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta. Esegue crapper e mutator su `formal/py-quality/queries.cjs` con il test mirato e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. Il worker non esegue `icm.cjs check`.

## File esatti

Tutti nuovi rispetto alla base:

- `formal/suites/py-quality.json`
- `formal/py-quality/properties.json`, `findings.json`, `cases.json`, `expected.json`, `queries.cjs`
- `formal/py-quality/tla/LintInstall.tla`, `LI_SAFE.cfg`, `LI_M1.cfg`, `LI_M2.cfg`, `LI_M3.cfg`
- `tests/formal-py-quality.test.cjs`

I nomi dei file tla sono una convenzione di questa catena: il verify li richiede tutti. Il passo CI della suite lo aggiunge 05_integrazione, non questa fase.

## Firme e formati controllati dal verify

- `formal/suites/py-quality.json` è esattamente `{version:1, properties:'formal/py-quality/properties.json', findings:'formal/py-quality/findings.json', cases:'formal/py-quality/cases.json', queries:'formal/py-quality/queries.cjs', expected:'formal/py-quality/expected.json', tlaDir:'formal/py-quality/tla'}`.
- `properties.json` ha esattamente le proprietà `T01` e `T02`.
- `node formal/gate.cjs --suite formal/suites/py-quality.json --json <file>` esce 0. Per T01 e T02 valgono `modello.ok` e `mutanti.ok`.
- T01 ha almeno 1 caso TLC del modello e almeno 3 mutanti. T02 ha almeno 1 query del modello e almeno 3 query mutanti.
- `LintInstall.tla` nomina rename e manifest; `queries.cjs` nomina lcov ed exit.
- `node --test tests/formal-py-quality.test.cjs tests/formal-ts-quality.test.cjs tests/formal-gate.test.cjs` passa.
- Nessuno skip, todo o only nel test nuovo, salvo uno skip motivato con win32, tool, formal, tlc o z3 nella stessa riga (strumento assente).
- La quality-receipt della fase è valida con il test mirato `tests/formal-py-quality.test.cjs`.

## Limiti

- Non toccare i file in KEEP del verify, tra cui `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/ts-quality/*`, `.caronte/lint/eslint-baseline.json`, `CLAUDE.md`, `package.json`, `install.cjs`.
- Se un test esistente si rompe per questa fase, il worker può adattarlo senza ridurre il numero di test né di assert.
- Nessun test lento (oltre un minuto). Nessun codice di prodotto fuori dai file elencati.

## Criteri di accettazione

1. La suite py-quality passa con il gate formale e ogni mutante è violato.
2. I modelli rappresentano le regole di decisione.md (installazione e check di ruff, verdetto del lint e della ricevuta pytest), non proprietà banali.
3. Il test nuovo verifica il risultato del gate sulla suite (modello e mutanti).
4. L'handoff ha la riga Dryer e il log; la ricevuta è valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Se TLC o Z3 non sono disponibili nell'ambiente, restituisci BLOCCATO con il comando che fallisce.
