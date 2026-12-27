# Decisione: Java con Maven, JaCoCo e SpotBugs

Fonte: valutazione di decisione-opus sulla raccolta (raccolta.md), più gli emendamenti nati dalle prove vere del 27/12/2026 (in fondo: prevalgono).

## 1. Comando dei test
`mvn -q -B -o test -Dsurefire.failIfNoSpecifiedTests=false -Dtest=<FQCN,…> [-pl <mod,…> -am]`. In runners.cjs `javaTestSelector(files, root) -> {modules, classes}`: da `[<modulo>/]src/test/java/demo/CalcTest.java` a `demo.CalcTest`. Messaggio: `File di test Java fuori da src/test/java: <percorso>`.
## 2. Copertura
`org.jacoco:jacoco-maven-plugin:0.8.12:prepare-agent test …:report`; file `<modulo>/target/site/jacoco/jacoco.xml`. Ricevuta: `coverage:{format:"jacoco",files:[{path,sha256}]}`. Prima si puliscono solo `target/jacoco.exec`, `target/site/jacoco/`, `target/mutation-workers/`. Messaggio: `Report JaCoCo assente dopo il lancio: <percorso>`. crapper e mutator con `--use-existing-coverage`.
## 3. Avvio di Maven
Windows: `cmd.exe /d /c mvnw.cmd|mvn`; altrove `sh ./mvnw` se c'è, se no `mvn`. Argomenti ammessi `^[A-Za-z0-9._:/=,#*@-]+$`. Messaggi: `Argomento Maven non ammesso: <arg>`; `Maven non trovato: né mvnw né mvn sul PATH`.
## 4. Versioni e impronta
Versioni java, maven, jacoco, spotbugs. Impronta con i pom.xml dei moduli e `.mvn/wrapper/maven-wrapper.properties`.
## 5. Costo per mutante
Niente bail-runner: un solo lancio con `-Dsurefire.skipAfterFailureCount=1 -Dsurefire.runOrder=alphabetical`, sempre `-o`, `--max-workers 2`. Messaggio: `Dipendenze Maven assenti in ~/.m2: esegui una volta mvn -B test nel progetto`.
## 6. SpotBugs
Zip della release GitHub 4.10.5, sha256 f8eb9cf4ac8e1b29b3e29567541eef3f30b3bf49ff3880670a7963092cd8a859, in `~/.caronte/lint-tools/spotbugs-f8eb9cf4`, estratto con `jar xf`, pubblicato con `publish` comune. Il runner dichiara `needsBuild` e `classDirs`. Confronto con l'elenco esistente (`.caronte/lint/spotbugs-baseline.json`) a multinsieme, chiave `path|ruleId|classe|metodo`, senza numero di riga. Chiave della ricevuta: `lintJava`.
- alta: NP_ALWAYS_NULL, NP_NULL_ON_SOME_PATH, NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE, RV_RETURN_VALUE_IGNORED, EC_UNRELATED_TYPES, ES_COMPARING_STRINGS_WITH_EQ, ES_COMPARING_PARAMETER_STRING_WITH_EQ, BC_IMPOSSIBLE_CAST, IL_INFINITE_RECURSIVE_LOOP, HE_EQUALS_USE_HASHCODE, SQL_NONCONSTANT_STRING_PASSED_TO_EXECUTE, OS_OPEN_STREAM, OBL_UNSATISFIED_OBLIGATION
- media: IS2_INCONSISTENT_SYNC, DM_DEFAULT_ENCODING, SF_SWITCH_FALLTHROUGH, UC_USELESS_CONDITION, DLS_DEAD_LOCAL_STORE, REC_CATCH_EXCEPTION, DMI_INVOKING_TOSTRING_ON_ARRAY
- bassa: SE_BAD_FIELD, URF_UNREAD_FIELD, UPM_UNCALLED_PRIVATE_METHOD
- spente con motivo: EI_EXPOSE_REP, EI_EXPOSE_REP2, CT_CONSTRUCTOR_THROW
## 7. Percorso leggero
Ammessi maven e `.java` di un solo modulo. pom.xml, `.mvn` o più moduli vanno alla catena: `Modifica a pom.xml o a più moduli Maven: serve la catena ICM`.
## 8. Modelli formali (suite java-quality)
TLA+ CoverageFreshness: il report letto appartiene al lancio corrente (mutante: niente pulizia). Z3: confronto a multinsieme (mutanti: insieme al posto di multinsieme; chiave con la riga).
## 9. Fasi
F1 runner-maven, F2 copertura-ricevuta, F3 spotbugs, F4 leggero-dryer, F5 formale e documenti (in ordine reale i modelli prima del codice).

## Emendamenti dalle prove vere
E1. FALSO VERDE: `-Dtest=b.NonEsiste` con `failIfNoSpecifiedTests=false` (serve per `-am`) esce con 0 senza eseguire niente, e restano i report del giro precedente. Quindi prima del lancio di copertura si tolgono i soli `target/surefire-reports/TEST-<FQCN>.xml` delle classi richieste e dopo si pretende che ognuna abbia il suo file nuovo con almeno un test eseguito (tests meno skipped > 0). Messaggio: `maven: nessun test eseguito in <FQCN>: controlla nome della classe e modulo`. Va anche nel modello TLA+ (secondo mutante: report di test vecchio accettato).
E2. `edu.umd.cs.findbugs.FindBugs2` avviato con java NON accetta `-textui` («Unknown option»). Comando: `java -cp '<lib>/*' edu.umd.cs.findbugs.FindBugs2 -xml:withMessages -low -auxclasspath <classi dei moduli e jar> -output <file> <cartelle classi>`. 2,6 s. Senza auxclasspath avvisa «The following classes needed for analysis were missing»: non è un errore, ma vanno passate le classi degli altri moduli.
E3. Tutti i 25 codici esistono nella 4.10.5. Un confronto `s == new String("k")` con s parametro dà ES_COMPARING_PARAMETER_STRING_WITH_EQ e non ES_COMPARING_STRINGS_WITH_EQ: aggiunta all'elenco alta.
E4. Due moduli: test `-pl b -am` 2,8 s; JaCoCo su a e b 4,6 s, un jacoco.xml per modulo; senza `-am` fallisce in offline (DependencyResolutionException). Maven offline senza artefatti: PluginResolutionException o DependencyResolutionException, uscita 1.
E5. mutator dalla radice di un progetto a due moduli con `sh ./mvnw`: 3 mutanti su 3 uccisi in 17,4 s; crapper legge i jacoco.xml di entrambi i moduli.
E6. `jar xf` estrae lo zip (27 voci in lib). Su Windows non provato: la CI lo prova.
E7. L'elenco `UPM_…`, `SE_…` ha SourceLine con `sourcepath` relativo al package: il percorso del file si ricava unendo la radice `src/main/java` del modulo. La riga giusta è la SourceLine figlia diretta di BugInstance con `primary="true"`, se no quella del metodo.
