# 02_runner_maven: Runner maven in rules.cjs e runners.cjs

Questa è una fase della catena `qualita-java-001` (`.icm/qualita-java/run.json`), che dipende da: `01_modelli`. Le fonti sono [decisione](../input/decisione.md), dove prevalgono gli emendamenti E1-E7, e [raccolta](../input/raccolta.md). La base è il commit indicato in [base](../input/base.txt). Tutti i percorsi sono relativi alla root del repository e i comandi si lanciano dalla root.

## Obiettivo
Runner maven in rules.cjs e runners.cjs: selettore delle classi di test, argomenti ammessi, avvio mvnw/mvn anche su Windows, prerequisiti, argomenti di copertura JaCoCo e lancio con arresto al primo fallimento senza bail-runner.

## Input
- Contratto e fonti: `.icm/qualita-java/input/decisione.md`, `.icm/qualita-java/input/raccolta.md` e `.icm/qualita-java/input/base.txt`.
- Riferimenti da imitare senza modificarli: `.claude/routing/delivery.cjs`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) lavora in TDD: prima i test, poi il codice. Scrive solo i file elencati qui sotto e l'handoff `.icm/qualita-java/02_runner_maven/output/qualita-java-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, il log delle azioni con i motivi e i mutanti equivalenti motivati.
- Il worker esegue soltanto `node --test tests/ub-runners-java.test.cjs tests/ub-runners.test.cjs tests/ub-runners-grammar.test.cjs tests/ub-runners-python.test.cjs`.
- L'orchestratore esegue la suite completa, poi crapper (CRAP<10), dryer e mutator su `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/ub-runners-java.test.cjs tests/ub-runners.test.cjs"`. Scrive inoltre `.icm/qualita-java/02_runner_maven/output/quality.json`, `.icm/qualita-java/02_runner_maven/output/review.json` e la ricevuta. Il worker non scrive ricevute.

## File esatti
- Da creare: `tests/ub-runners-java.test.cjs`.
- Da modificare (devono differire dalla base): `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `tests/ub-runners.test.cjs`.
- Test esistenti da far passare, adattabili senza ridurre `assert.` e `test(` e senza aggiungere skip, todo o only: `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`, `tests/ub-runners-python.test.cjs`.
- Da non toccare: tutti gli altri file. In particolare `.claude/routing/icm.cjs`, `.claude/routing/delivery.cjs`, `.claude/hooks/delegation-context.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `install.cjs`, `auto-update.cjs`, `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/suites/py-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/routing.test.cjs`.

## Firme e messaggi controllati dal verify
- `rules.cjs` contiene `RUNNERS.maven`. `runners.cjs` contiene `RUNNER_NAMES` con `maven` ed esporta `javaTestSelector(tests, root)` e `mavenLauncher(root, platform, env)`.
- `javaTestSelector` restituisce `{modules, classes}`. Per `b/src/test/java/demo/CalcTest.java` dà `{modules:['b'],classes:['demo.CalcTest']}`. Per la radice dà `modules:[]`. Un file fuori da src/test/java solleva `File di test Java fuori da src/test/java: <file>`.
- `runArgs('maven',[CB],v,root)` finisce con `-q -B -o test -Dsurefire.failIfNoSpecifiedTests=false -Dtest=demo.CalcTest -pl b -am`. Il prefisso è uno tra `[]`, `['./mvnw']`, `['/d','/c','mvnw.cmd']` e `['/d','/c','mvn']`. Per la radice non c'è `-pl`. Con due moduli si usa `-pl a,b -am`, con i moduli in qualsiasi ordine, e le classi vanno in `-Dtest=` separate da virgola. Ogni argomento deve rispettare `^[A-Za-z0-9._:/=,#*@-]+$`, altrimenti si solleva `Argomento Maven non ammesso: <arg>`.
- `mavenLauncher` restituisce `{command,prefix}`:
  - win32 con mvnw.cmd: `cmd.exe` e `/d /c mvnw.cmd`;
  - linux con mvnw: `sh` e `./mvnw`;
  - `mvn` trovato sul PATH: `mvn` e `[]` su linux, `cmd.exe` e `/d /c mvn` su win32;
  - nessuno dei due: errore `Maven non trovato: né mvnw né mvn sul PATH`.
  `executable('maven',root,platform)` usa `mavenLauncher`.
- `missingPrereqs(root,'maven',{home,env,platform})` restituisce stringhe o `{message}`:
  - senza `~/.m2/repository`: `Dipendenze Maven assenti in ~/.m2: esegui una volta mvn -B test nel progetto`;
  - senza Maven: il messaggio di Maven non trovato;
  - con tutti i prerequisiti: `[]`.
- `bailCommand('maven',…)` non usa bail-runner e include `-Dsurefire.skipAfterFailureCount=1`, `-Dsurefire.runOrder=alphabetical`, ` -o ` e `-Dtest=`. Vale il round trip `parseTestCommand(formatTestCommand('maven',[CB]))` con `{runner:'maven',tests:[CB]}`.
- `coverageArgs('maven',[CB],[src],root,v,null)` mette `org.jacoco:jacoco-maven-plugin:0.8.12:prepare-agent`, poi `test`, poi `…:report`, e include `-o`, `-B`, `-Dtest=demo.CalcTest`, `-Dsurefire.failIfNoSpecifiedTests=false`, `-pl`, `b` e `-am` (E4).
- Per node, vitest, jest e pytest le funzioni `formatTestCommand`, `runArgs`, `bailCommand`, `parseTestCommand`, `coverageArgs` ed `executable` danno lo stesso risultato della base: il verify lo confronta con un `git archive`.

## Test richiesti
Prima del codice scrivi in `tests/ub-runners-java.test.cjs` un caso per ogni riga sopra, con progetti temporanei multi-modulo e il PATH simulato. Non serve Maven reale. Nei test nuovi lo skip è ammesso solo su una riga condizionata (`?`, `if`, `&&` oppure `||`) che nomina lo strumento assente.

## Limiti
- Non toccare `delivery.cjs` né il comportamento degli altri runner. Gli argomenti di Maven si passano come array, senza shell, tranne `cmd.exe /d /c` su win32.
- Non sono ammessi file fuori dall'elenco, né modifiche agli input o agli output delle fasi precedenti, né dipendenze npm nuove.

## Criteri di accettazione
- Passano tutti i test di `node --test tests/ub-runners-java.test.cjs tests/ub-runners.test.cjs tests/ub-runners-grammar.test.cjs tests/ub-runners-python.test.cjs`, con le firme e i messaggi identici a quelli indicati sopra.
- Il verify della fase esce con 0. Controlla base, file nuovi e modificati, file da non toccare, conteggio dei test, riga Dryer, test, firme e ricevuta `quality-receipt.cjs check .icm/qualita-java/02_runner_maven --tests tests/ub-runners-java.test.cjs tests/ub-runners.test.cjs`.

## Criterio di arresto
Fermati quando i test della fase passano e l'handoff è scritto. Se manca uno strumento indispensabile o una firma è in conflitto con la decisione, restituisci `BLOCCATO` con il dato mancante, senza aggirare il verify.

## RT
I test mirati per mutator e ricevuta sono `tests/ub-runners-java.test.cjs`, `tests/ub-runners.test.cjs`.
