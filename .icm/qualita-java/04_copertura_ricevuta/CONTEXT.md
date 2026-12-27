# 04_copertura_ricevuta: In ub-quality e nella ricevuta

Questa è una fase della catena `qualita-java-001` (`.icm/qualita-java/run.json`), che dipende da: `03_spotbugs`. Le fonti sono [decisione](../input/decisione.md), dove prevalgono gli emendamenti E1-E7, e [raccolta](../input/raccolta.md). La base è il commit indicato in [base](../input/base.txt). Tutti i percorsi sono relativi alla root del repository e i comandi si lanciano dalla root.

## Obiettivo
In ub-quality e nella ricevuta: copertura JaCoCo per modulo con pulizia mirata, report surefire nuovi obbligatori (E1), passo lintJava, versioni java/maven/jacoco/spotbugs e impronta Maven nella ricevuta, crapper e mutator con la copertura esistente.

## Input
- Contratto e fonti: `.icm/qualita-java/input/decisione.md`, `.icm/qualita-java/input/raccolta.md` e `.icm/qualita-java/input/base.txt`.
- Riferimenti da imitare senza modificarli: `tests/ub-quality-select-ts.test.cjs`, `tests/quality-receipt-lint.test.cjs`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) lavora in TDD: prima i test, poi il codice. Scrive solo i file elencati qui sotto e l'handoff `.icm/qualita-java/04_copertura_ricevuta/output/qualita-java-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, il log delle azioni con i motivi e i mutanti equivalenti motivati.
- Il worker esegue soltanto `node --test tests/ub-quality-java.test.cjs tests/quality-receipt-java.test.cjs tests/ub-quality-select-ts-mutate.test.cjs tests/ub-quality-python.test.cjs tests/quality-receipt.test.cjs tests/ub-quality-select-ts.test.cjs tests/quality-receipt-lint.test.cjs tests/ub-quality-lint.test.cjs tests/quality-receipt-python.test.cjs tests/ub-quality.test.cjs tests/quality-receipt-runners.test.cjs`.
- L'orchestratore esegue la suite completa, poi crapper (CRAP<10), dryer e mutator su `tools/ub-quality/ub-quality.cjs`, `.claude/routing/quality-receipt.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/ub-quality-java.test.cjs tests/quality-receipt-java.test.cjs tests/ub-quality-select-ts.test.cjs tests/quality-receipt-lint.test.cjs tests/ub-quality-select-ts-mutate.test.cjs tests/ub-quality-lint.test.cjs tests/quality-receipt-python.test.cjs"`. Scrive inoltre `.icm/qualita-java/04_copertura_ricevuta/output/quality.json`, `.icm/qualita-java/04_copertura_ricevuta/output/review.json` e la ricevuta. Il worker non scrive ricevute.

## File esatti
- Da creare: `tests/ub-quality-java.test.cjs`, `tests/quality-receipt-java.test.cjs`, `tests/ub-quality-select-ts-mutate.test.cjs`.
- Da modificare (devono differire dalla base): `tools/ub-quality/ub-quality.cjs`, `.claude/routing/quality-receipt.cjs`, `tests/ub-quality-python.test.cjs`, `tests/quality-receipt.test.cjs`.
- Test esistenti da far passare, adattabili senza ridurre `assert.` e `test(` e senza aggiungere skip, todo o only: `tests/ub-quality.test.cjs`, `tests/ub-quality-python.test.cjs`, `tests/ub-quality-lint.test.cjs`, `tests/quality-receipt.test.cjs`, `tests/quality-receipt-python.test.cjs`, `tests/quality-receipt-runners.test.cjs`.
- Da non toccare: tutti gli altri file. In particolare `.claude/routing/icm.cjs`, `.claude/routing/delivery.cjs`, `.claude/hooks/delegation-context.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `install.cjs`, `auto-update.cjs`, `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/suites/py-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/routing.test.cjs`.

## Firme e messaggi controllati dal verify
- `ub-quality.cjs` esporta `cleanJavaCoverage(root,modules,classes)`, `surefireErrors(root,modules,classes,startMs)` e `jacocoCoverage(root,modules)`, e ciascuna è usata nel lancio, cioè appare almeno due volte come `nome(`. `quality-receipt.cjs` esporta `mavenFiles(root)` e la usa nell'impronta.
- `cleanJavaCoverage(T,['b'],['demo.CalcTest'])`:
  - toglie `b/target/jacoco.exec`, `b/target/site/jacoco`, `b/target/mutation-workers` e `b/target/surefire-reports/TEST-demo.CalcTest.xml`;
  - lascia `TEST-demo.OtherTest.xml`, `classes/` e `a/target/jacoco.exec`;
  - con `([],['demo.RootTest'])` toglie `target/jacoco.exec`.
- `surefireErrors` restituisce `['maven: nessun test eseguito in demo.CalcTest: controlla nome della classe e modulo']` se il report manca, se è anteriore a `startMs` o se ha tutti i test saltati. Restituisce `[]` se il report è nuovo e ha test eseguiti (E1).
- `jacocoCoverage(T,['b'])` restituisce `{format:'jacoco',files:[{path:'b/target/site/jacoco/jacoco.xml',sha256}]}`. Se un report manca solleva `Report JaCoCo assente dopo il lancio: a/target/site/jacoco/jacoco.xml`.
- `mavenFiles(M)` restituisce, in ordine, `.mvn/wrapper/maven-wrapper.properties`, i `pom.xml` dei moduli elencati in `<modules>` e `pom.xml`. I pom non elencati restano esclusi.
- `LINT_STEPS` contiene il passo `key:'lintJava'`, con `ext` che riconosce `.java` e non `.py` e con `install` che contiene `lint-tools.cjs install spotbugs`.
- Nella ricevuta compaiono le versioni java, maven, jacoco e spotbugs. Mutator riusa la copertura esistente e lancia `sh ./mvnw` (E5).
- `ub-quality.cjs` prova la lettura dei file `.java` con un canarino proprio, `'__caronte_canary__.java'`, come per Python (`__caronte_canary__.py`).

## Test richiesti
In `tests/ub-quality-java.test.cjs` e `tests/quality-receipt-java.test.cjs` metti un caso per ogni riga sopra, con progetti temporanei. Il lancio Maven reale va in un caso con skip condizionato all'assenza di mvn o java. Il test nuovo `tests/ub-quality-select-ts-mutate.test.cjs` copre `mutateFile`, `executedFor` e `withCoverageDir` attraverso `tools/ub-quality/ub-quality.cjs` (il verify controlla che li nomini). `tests/ub-quality-python.test.cjs` e `tests/quality-receipt.test.cjs` si adattano senza togliere asserzioni. Nei test nuovi lo skip è ammesso solo su una riga condizionata (`?`, `if`, `&&` oppure `||`) che nomina lo strumento assente.

## Limiti
- Non modificare `runners.cjs`, perché `coverageArgs` maven appartiene alla fase 02. Non modificare i file SpotBugs della fase 03: si usano soltanto.
- Non sono ammessi file fuori dall'elenco, né modifiche agli input o agli output delle fasi precedenti, né dipendenze npm nuove.

## Criteri di accettazione
- Passano tutti i test di `node --test tests/ub-quality-java.test.cjs tests/quality-receipt-java.test.cjs tests/ub-quality-select-ts-mutate.test.cjs tests/ub-quality-python.test.cjs tests/quality-receipt.test.cjs tests/ub-quality-select-ts.test.cjs tests/quality-receipt-lint.test.cjs tests/ub-quality-lint.test.cjs tests/quality-receipt-python.test.cjs tests/ub-quality.test.cjs tests/quality-receipt-runners.test.cjs`, con le firme e i messaggi identici a quelli indicati sopra.
- Il verify della fase esce con 0. Controlla base, file nuovi e modificati, file da non toccare, conteggio dei test, riga Dryer, test, firme e ricevuta `quality-receipt.cjs check .icm/qualita-java/04_copertura_ricevuta --tests tests/ub-quality-java.test.cjs tests/quality-receipt-java.test.cjs tests/ub-quality-select-ts.test.cjs tests/quality-receipt-lint.test.cjs tests/ub-quality-select-ts-mutate.test.cjs tests/ub-quality-lint.test.cjs tests/quality-receipt-python.test.cjs`.

## Criterio di arresto
Fermati quando i test della fase passano e l'handoff è scritto. Se manca uno strumento indispensabile o una firma è in conflitto con la decisione, restituisci `BLOCCATO` con il dato mancante, senza aggirare il verify.

## RT
I test mirati per mutator e ricevuta sono `tests/ub-quality-java.test.cjs`, `tests/quality-receipt-java.test.cjs`, `tests/ub-quality-select-ts.test.cjs`, `tests/quality-receipt-lint.test.cjs`, `tests/ub-quality-select-ts-mutate.test.cjs`, `tests/ub-quality-lint.test.cjs`, `tests/quality-receipt-python.test.cjs`. `tests/ub-quality-select-ts.test.cjs` (circa 1 s) e `tests/quality-receipt-lint.test.cjs` (circa 2 s) sono input della fase, da non modificare: coprono `collectReceipt`, `buildReceipt`, `runReceipt`, `testsFor`, `receiptCoverage`, `fingerprintReasons` e `lcovReasons`, che la fase modifica e che i due test Java non raggiungono, per cui senza di loro crapper le vede scoperte. `tests/ub-quality-select-ts-mutate.test.cjs` (nuovo, output della fase) copre `mutateFile`, `executedFor` e `withCoverageDir`. `tests/ub-quality-lint.test.cjs` e `tests/quality-receipt-python.test.cjs` (circa 5 s ciascuno, già tra i test esistenti da far passare) uccidono i mutanti in `collectReceipt`, `runReceipt` e `lcovReasons`. `tests/ub-quality.test.cjs` e `tests/quality-receipt.test.cjs` durano oltre due minuti ciascuno: restano tra i test eseguiti dal verify (limite 600000 ms per il verify, 400000 ms per il lancio dei test), ma non tra i test mirati della ricevuta e di mutator.
