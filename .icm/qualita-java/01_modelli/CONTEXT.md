# 01_modelli: Modelli formali Java prima del codice

Questa è una fase della catena `qualita-java-001` (`.icm/qualita-java/run.json`), che dipende da: nessuna. Le fonti sono [decisione](../input/decisione.md), dove prevalgono gli emendamenti E1-E7, e [raccolta](../input/raccolta.md). La base è il commit indicato in [base](../input/base.txt). Tutti i percorsi sono relativi alla root del repository e i comandi si lanciano dalla root.

## Obiettivo
Modelli formali Java prima del codice: TLA+ CoverageFreshness (report letti del lancio corrente) e Z3 sulla baseline SpotBugs come multinsieme con chiave senza riga, ciascuno con due mutanti violati.

## Input
- Contratto e fonti: `.icm/qualita-java/input/decisione.md`, `.icm/qualita-java/input/raccolta.md` e `.icm/qualita-java/input/base.txt`.
- Riferimenti da imitare senza modificarli: `formal/suites/py-quality.json`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`.

## Chi scrive cosa
- Il worker (implementazione-sonnet) lavora in TDD: prima i test, poi il codice. Scrive solo i file elencati qui sotto e l'handoff `.icm/qualita-java/01_modelli/output/qualita-java-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, il log delle azioni con i motivi e i mutanti equivalenti motivati.
- Il worker esegue soltanto `node --test tests/formal-java-quality.test.cjs tests/formal-py-quality.test.cjs tests/formal-gate.test.cjs`.
- L'orchestratore esegue la suite completa, poi crapper (CRAP<10), dryer e mutator su `formal/java-quality/queries.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/formal-java-quality.test.cjs"`. Scrive inoltre `.icm/qualita-java/01_modelli/output/quality.json`, `.icm/qualita-java/01_modelli/output/review.json` e la ricevuta. Il worker non scrive ricevute.

## File esatti
- Da creare: `formal/suites/java-quality.json`, `formal/java-quality/properties.json`, `formal/java-quality/findings.json`, `formal/java-quality/cases.json`, `formal/java-quality/expected.json`, `formal/java-quality/queries.cjs`, `formal/java-quality/tla/CoverageFreshness.tla`, `formal/java-quality/tla/CF_SAFE.cfg`, `formal/java-quality/tla/CF_M1.cfg`, `formal/java-quality/tla/CF_M2.cfg`, `tests/formal-java-quality.test.cjs`.
- Da modificare (devono differire dalla base): nessuno.
- Test esistenti da far passare, adattabili senza ridurre `assert.` e `test(` e senza aggiungere skip, todo o only: `tests/formal-py-quality.test.cjs`, `tests/formal-gate.test.cjs`.
- Da non toccare: tutti gli altri file. In particolare `.claude/routing/icm.cjs`, `.claude/routing/delivery.cjs`, `.claude/hooks/delegation-context.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `install.cjs`, `auto-update.cjs`, `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/suites/py-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/routing.test.cjs`.

## Firme e messaggi controllati dal verify
- `formal/suites/java-quality.json` è esattamente `{"version":1,"properties":"formal/java-quality/properties.json","findings":"formal/java-quality/findings.json","cases":"formal/java-quality/cases.json","queries":"formal/java-quality/queries.cjs","expected":"formal/java-quality/expected.json","tlaDir":"formal/java-quality/tla"}`, con la struttura della suite `py-quality` presa a modello.
- In `properties.json` le chiavi di `properties` sono esattamente `T01` e `T02`.
- `node formal/gate.cjs --suite formal/suites/java-quality.json --json <tmp>` esce con 0.
- T01 (TLA+, `tla/CoverageFreshness.tla`) deve avere `modello.ok` e `mutanti.ok`, almeno 1 caso nel modello e 2 nei mutanti. Il modello sicuro è `CF_SAFE.cfg`, mentre `CF_M1.cfg` corrisponde a «niente pulizia» e `CF_M2.cfg` a «report vecchio accettato» (E1). Il testo deve nominare surefire, jacoco e clean. Se non regge, il messaggio è `T01 (TLA+): servono il modello sicuro e due mutanti TLC`.
- T02 (Z3, `queries.cjs`) richiede almeno 1 query sul modello e 2 sui mutanti. Il modello tratta la baseline come multinsieme con chiave `path|ruleId|classe|metodo`. I mutanti sono «insieme» e «chiave con la riga». Il testo deve contenere line/riga e method/metodo. Se non regge, il messaggio è `T02 (Z3): servono una query del modello e due mutanti`.

## Test richiesti
`tests/formal-java-quality.test.cjs` esegue TLC sul modello sicuro (deve reggere) e su ciascun mutante (deve violare), poi Z3 sulle query di modello e mutanti. Lo skip è ammesso solo se manca tlc/z3 ed è scritto in forma condizionata, per esempio `{skip: !haveTlc && 'tlc assente'}`. Nei test nuovi lo skip è ammesso solo su una riga condizionata (`?`, `if`, `&&` oppure `||`) che nomina lo strumento assente.

## Limiti
- Non si scrive codice di prodotto. I modelli descrivono il comportamento atteso nelle fasi 02-04.
- Non sono ammessi file fuori dall'elenco, né modifiche agli input o agli output delle fasi precedenti, né dipendenze npm nuove.

## Criteri di accettazione
- Passano tutti i test di `node --test tests/formal-java-quality.test.cjs tests/formal-py-quality.test.cjs tests/formal-gate.test.cjs`, con le firme e i messaggi identici a quelli indicati sopra.
- Il verify della fase esce con 0. Controlla base, file nuovi e modificati, file da non toccare, conteggio dei test, riga Dryer, test, firme e ricevuta `quality-receipt.cjs check .icm/qualita-java/01_modelli --tests tests/formal-java-quality.test.cjs`.

## Criterio di arresto
Fermati quando i test della fase passano e l'handoff è scritto. Se manca uno strumento indispensabile o una firma è in conflitto con la decisione, restituisci `BLOCCATO` con il dato mancante, senza aggirare il verify.

## RT
I test mirati per mutator e ricevuta sono `tests/formal-java-quality.test.cjs`.
