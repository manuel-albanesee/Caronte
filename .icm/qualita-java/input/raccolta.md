# Raccolta per la decisione Java (fatti misurati dal coordinatore, 27/12/2026)

## Vincoli dell'utente
- Java per ultimo, solo Maven con JaCoCo (niente Gradle). SpotBugs per l'analisi statica, niente server SonarQube. Regole gia' approvate: scansione di tutto il codice con elenco dei problemi esistenti, blocco dei soli problemi nuovi sul codice modificato, eccezioni motivate (>= 20 caratteri), strumento mancante = non eseguito, regole su complessita' (crapper) e duplicati (dryer) spente.
- Si usano TLA+ e Z3 (suite formale piccola come ts-quality e py-quality) e si registra che cosa trovano.
- Caronte non installa dipendenze del progetto. Test validi su Windows e Ubuntu, nessun test lento.

## Che cosa c'e' gia' (ramo Python, base di questo lavoro)
- `.claude/routing/rules.cjs` RUNNERS (prefix, bin, pkg), `.claude/routing/runners.cjs` (PARSERS per primo token, format, run, coverage, prereqs, exec). `delivery.cjs` ha gia' il runner `maven`: il file del test e' `pom.xml` e il selettore e' la classe (`-Dtest=<Classe>[#metodo] test`), su Windows `cmd.exe /d /c mvn`.
- Per pytest: testCommand canonico `python -m pytest -p no:cacheprovider <file...>`, copertura in `target/coverage/python/lcov.info`, `--use-existing-coverage` a crapper e mutator, versioni nella ricevuta (`python`), con pytest si tengono tutti i test del piano.
- `tools/ub-quality/bail-runner.cjs --runner=<nome> <file...>` esegue un file di test alla volta e si ferma al primo fallimento.
- `tools/static-analysis/analyzers.cjs`: registro (id, matches, rules, baseline, exceptions, runner, toolId, check). Il runner riceve su stdin `{toolsDir, root, files:[{path,text}]}` e restituisce problemi `{path, ruleId, line, column, message}`. `lint.cjs check --base <sha> --json` confronta i problemi del testo attuale con quelli del testo alla base: per ESLint e Ruff basta il testo del file.
- Ricevuta: chiavi `lint` (eslint) e `lintPython` (ruff). `lint-receipt.cjs` ha una tabella di voci.
- Dryer: canarino per famiglia, tabella CANARIES. Percorso leggero: `qualityRunners` e `qualityExt`.
- Installatore `lint-tools.cjs`: cartella `~/.caronte/lint-tools/<nome>-<sha8>`, manifest, `publish` atomico comune.

## Prove vere nel container (Java 21, Maven, progetto minimo JUnit 5.11.4, surefire 3.5.2)
- `mvn -q -B test -Dtest=CalcTest`: 12 s la prima volta (scarica), poi circa 3-4 s per lancio.
- `mvn -q -B org.jacoco:jacoco-maven-plugin:0.8.12:prepare-agent test -Dtest=CalcTest org.jacoco:jacoco-maven-plugin:0.8.12:report`: 7,7 s, produce `target/site/jacoco/jacoco.xml` (e' la versione che crapper usa da solo; l'ultima e' la 0.8.16). Non serve cambiare il pom.
- crapper `--use-existing-coverage` legge quel file: shipping CC 4, 100%, CRAP 4.
- mutator `--use-existing-coverage --mutate-all --max-workers 2 --test-command "mvn -q -B -o test -Dtest=CalcTest"`: 4 mutanti su 4 uccisi in 20,7 s; crea `target/mutation-workers` (cartella sotto target). Il comando deve usare Maven sul PATH; il mutator compila nel worker.
- SpotBugs con `mvn -q -B com.github.spotbugs:spotbugs-maven-plugin:4.10.5.0:spotbugs`: 18,7 s la prima volta, scrive `target/spotbugsXml.xml`; analizza le CLASSI compilate, non il testo. Quindi il confronto con la base richiede di compilare anche la versione base (copia temporanea del modulo) oppure di confrontare con l'elenco dei problemi esistenti.
- Lo zip autonomo di SpotBugs 4.10.5 NON e' su Maven Central (404); e' nella release GitHub ufficiale: `https://github.com/spotbugs/spotbugs/releases/download/4.10.5/spotbugs-4.10.5.zip`, 15.978.053 byte, sha256 `f8eb9cf4ac8e1b29b3e29567541eef3f30b3bf49ff3880670a7963092cd8a859`, 26 jar in `lib/`. Si lancia senza Maven con `java -cp 'spotbugs-4.10.5/lib/*' edu.umd.cs.findbugs.FindBugs2 -textui -xml:withMessages -low -output <file> <cartella classi>`. Node non ha un lettore zip di serie: serve `jar xf` del JDK, o altro.
- La JVM stampa su stderr «Picked up JAVA_TOOL_OPTIONS» quando la variabile esiste: non e' un errore.

## Domande
1. testCommand canonico per la ricevuta (file di test nel comando, come gli altri runner, o classi?). Come passare dai file `src/test/java/demo/CalcTest.java` a `-Dtest=demo.CalcTest`, moduli multipli compresi.
2. Copertura: chi lancia JaCoCo, dove finisce, come entra nella ricevuta (oggi lcov.info con sha), come si pulisce `target` senza toccare il resto.
3. Come lanciare `mvn` su Windows senza problemi di shell e su progetti con `mvnw`.
4. Impronta e versioni nella ricevuta (java, maven, jacoco).
5. Un test alla volta con bail-runner costa 3-4 s per lancio per mutante: ordine dei test, un solo lancio con tutte le classi, o altro; offline `-o`.
6. SpotBugs: plugin o zip fissato; insieme di regole (codici con gravita' alta/media/bassa, spenti con motivo); confronto con la base; come adattare il protocollo del runner (serve il progetto compilato); classi in errore di compilazione.
7. Che cosa si puo' ammettere nel percorso leggero.
8. Modelli formali: quali due proprieta' utili e con quali mutanti (una TLA+, una Z3), non banali.
9. Divisione in fasi ICM (massimo 5) e test di accettazione per fase.
