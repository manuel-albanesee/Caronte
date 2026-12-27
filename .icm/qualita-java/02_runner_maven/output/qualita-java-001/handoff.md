# Handoff 02_runner_maven

Dryer: 2 coppie toccate, 2 motivate, 171 non toccate, log 8947640c0bf4

## Esito
Runner maven in rules.cjs e runners.cjs; test in tests/ub-runners-java.test.cjs. I quattro file di test mirati passano (0 fallimenti).

## Criteri di accettazione
- Passano i test di `tests/ub-runners-java.test.cjs`, `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`, `tests/ub-runners-python.test.cjs`: soddisfatto.
- Il verify della fase e la ricevuta restano all'orchestratore.

## Log di azioni e motivi
- rules.cjs: `RUNNERS.maven = { prefix: ['mvn','test'], bin: null, pkg: null }`; prefisso più semplice, rileggibile da parseTestCommand con testa `mvn`.
- runners.cjs: parseMaven (testa `mvn`), formatMaven, javaTestSelector, mavenLauncher, mavenRun, mavenCoverage, mavenPrereqs, mavenExec, mavenBail; ogni funzione sotto complessità 8.
- runArgs riceve `root` come quarto parametro opzionale; bailCommand usa una voce `bail` della tabella, solo per maven, quindi gli altri runner restano identici (anche runner non registrati).
- Un test nella radice azzera `-pl`: altrimenti il modulo della radice verrebbe escluso.
- PATH letto con path.delimiter e chiave PATH o Path; su win32 cerca mvn.cmd, mvn.bat, mvn.exe.
- Correzione: bailCommand(runner, tests, root) ora usa mavenLauncher(root), cioè mvnw se c'è nella radice, altrimenti `mvn` dal PATH. La versione precedente di questo handoff diceva il contrario.
- Aggiunti: cleanSurefire (pulisce i report vecchi), surefireErrors (legge i report dei moduli dei test, non solo quelli della radice), JACOCO_VERSION (versione fissata del plugin di copertura), testFileOf (un piano Maven ha pom.xml come file e la classe come selettore).
- tests/ub-runners.test.cjs: elenco RUNNER_NAMES aggiornato con 'maven', nessuna asserzione ridotta.

## Mutanti equivalenti
Nessuno valutato (mutator non eseguito dal worker).

## Duplicazioni motivate
- 682c9f4a6c91 (`.claude/routing/runners.cjs` 344-347 con `tools/caronte-bench/review.cjs` 37-40): runners.cjs è distribuito nel kit e non può dipendere da `tools/`, quindi la duplicazione resta.
- 726f1b1cb45b (`.claude/routing/runners.cjs` 349-352 con `tools/ub-quality/ub-quality.cjs` 208-211): stesso motivo, il kit non può importare da `tools/`.
