# 03_spotbugs: Analisi statica Java con SpotBugs 4.10.5

Questa è una fase della catena `qualita-java-001` (`.icm/qualita-java/run.json`), che dipende da: `02_runner_maven`. Le fonti sono [decisione](../input/decisione.md), dove prevalgono gli emendamenti E1-E7, e [raccolta](../input/raccolta.md). La base è il commit indicato in [base](../input/base.txt). Tutti i percorsi sono relativi alla root del repository e i comandi si lanciano dalla root.

## Obiettivo
Analisi statica Java con SpotBugs 4.10.5: regole, installazione verificata, runner FindBugs2, analizzatore .java, baseline multinsieme senza riga e chiave lintJava nella ricevuta di lint.

## Input
- Contratto e fonti: `.icm/qualita-java/input/decisione.md`, `.icm/qualita-java/input/raccolta.md` e `.icm/qualita-java/input/base.txt`.
- Riferimenti da imitare senza modificarli: `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) lavora in TDD: prima i test, poi il codice. Scrive solo i file elencati qui sotto e l'handoff `.icm/qualita-java/03_spotbugs/output/qualita-java-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, il log delle azioni con i motivi e i mutanti equivalenti motivati.
- Il worker esegue soltanto `node --test tests/spotbugs-lint.test.cjs tests/lint.test.cjs tests/lint-tools.test.cjs tests/ruff-lint.test.cjs tests/lint-compare.test.cjs tests/lint-receipt.test.cjs`.
- L'orchestratore esegue la suite completa, poi crapper (CRAP<10), dryer e mutator su `tools/static-analysis/spotbugs-rules.cjs`, `tools/static-analysis/spotbugs-runner.cjs`, `tools/static-analysis/lint-tools.cjs`, `tools/static-analysis/analyzers.cjs`, `tools/static-analysis/lint-compare.cjs`, `tools/static-analysis/lint.cjs`, `.claude/routing/lint-receipt.cjs`, `tools/static-analysis/lint-backlog.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/spotbugs-lint.test.cjs"`. Scrive inoltre `.icm/qualita-java/03_spotbugs/output/quality.json`, `.icm/qualita-java/03_spotbugs/output/review.json` e la ricevuta. Il worker non scrive ricevute.

## File esatti
- Da creare: `tools/static-analysis/spotbugs-rules.cjs`, `tools/static-analysis/spotbugs-runner.cjs`, `tests/spotbugs-lint.test.cjs`.
- Da modificare (devono differire dalla base): `tools/static-analysis/lint-tools.cjs`, `tools/static-analysis/analyzers.cjs`, `tools/static-analysis/lint-compare.cjs`, `tools/static-analysis/lint.cjs`, `.claude/routing/lint-receipt.cjs`, `tools/static-analysis/lint-backlog.cjs`, `tests/lint.test.cjs`, `tests/lint-tools.test.cjs`, `tests/ruff-lint.test.cjs`.
- Test esistenti da far passare, adattabili senza ridurre `assert.` e `test(` e senza aggiungere skip, todo o only: `tests/lint-tools.test.cjs`, `tests/lint-compare.test.cjs`, `tests/lint-receipt.test.cjs`, `tests/lint.test.cjs`, `tests/ruff-lint.test.cjs`.
- Da non toccare: tutti gli altri file. In particolare `.claude/routing/icm.cjs`, `.claude/routing/delivery.cjs`, `.claude/hooks/delegation-context.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `install.cjs`, `auto-update.cjs`, `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/suites/py-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/routing.test.cjs`.

## Firme e messaggi controllati dal verify
- `spotbugs-rules.cjs` esporta `RULES` con 23 chiavi `spotbugs/<CODE>`, ciascuna con `severity`. Le severità sono:
  - alta: BC_IMPOSSIBLE_CAST, EC_UNRELATED_TYPES, ES_COMPARING_PARAMETER_STRING_WITH_EQ, ES_COMPARING_STRINGS_WITH_EQ, HE_EQUALS_USE_HASHCODE, IL_INFINITE_RECURSIVE_LOOP, NP_ALWAYS_NULL, NP_NULL_ON_SOME_PATH, NP_NULL_ON_SOME_PATH_FROM_RETURN_VALUE, OBL_UNSATISFIED_OBLIGATION, OS_OPEN_STREAM, RV_RETURN_VALUE_IGNORED, SQL_NONCONSTANT_STRING_PASSED_TO_EXECUTE;
  - media: DLS_DEAD_LOCAL_STORE, DMI_INVOKING_TOSTRING_ON_ARRAY, DM_DEFAULT_ENCODING, IS2_INCONSISTENT_SYNC, REC_CATCH_EXCEPTION, SF_SWITCH_FALLTHROUGH, UC_USELESS_CONDITION;
  - bassa: SE_BAD_FIELD, UPM_UNCALLED_PRIVATE_METHOD, URF_UNREAD_FIELD.
  `OFF` contiene CT_CONSTRUCTOR_THROW, EI_EXPOSE_REP ed EI_EXPOSE_REP2, ciascuna con un motivo di almeno 10 caratteri. `rulesSha256()` restituisce 64 cifre esadecimali.
- `lint-tools.cjs` contiene lo sha `f8eb9cf4ac8e1b29b3e29567541eef3f30b3bf49ff3880670a7963092cd8a859`, `4.10.5`, `spotbugs-f8eb9cf4` e l'estrazione con `jar` e `'xf'` (E6). Esporta `installSpotbugs` e `checkSpotbugs`.
- `spotbugs-runner.cjs`:
  - `spotbugsArgs({lib,aux,output,classDirs})` restituisce `['-cp', path.join(lib,'*'), 'edu.umd.cs.findbugs.FindBugs2', '-xml:withMessages', '-low', '-auxclasspath', aux.join(path.delimiter), '-output', output, ...classDirs]`, senza `-textui` nel file (E2);
  - `needsBuild === true`;
  - `classDirs(root, sorgenti)` dà `b/target/classes` e `target/classes`;
  - `toFindings(xml, 'b/src/main/java')` restituisce `{path,ruleId,line,className,methodName,message}`, con path dato dal sourcepath unito alla cartella (E7). La riga viene dalla SourceLine primaria figlia diretta di BugInstance, altrimenti dalla SourceLine del metodo.
- `analyzerFor('.java')` restituisce `id:'spotbugs'`, `baseline:'.caronte/lint/spotbugs-baseline.json'` ed `exceptions:'.caronte/lint/spotbugs-exceptions.json'`. `.py` resta ruff.
- `lint.fingerprint`: l'id di un finding SpotBugs non dipende dalla riga e dipende da `methodName`. `lint-compare.classify` conta la baseline come multinsieme: due finding con un solo id in baseline danno new 1 e old 1.
- `lint-receipt.cjs` contiene `lintJava`, `spotbugs` e il messaggio `nessun file Java`.
- `lint-backlog.cjs`: il taglio dell'elenco (`prune`) confronta le voci come multinsieme, perché SpotBugs non ha righe stabili. `keepByCount(entries, findings)` tiene per ogni id al più tante voci quante sono le occorrenze attuali ed è usata in `pruneOne`, al posto del vecchio filtro a insieme `entries.filter(e => ids.has(e.id))`.

## Test richiesti
In `tests/spotbugs-lint.test.cjs` metti un caso per ogni riga sopra, con XML SpotBugs costruito nel test. L'installazione e il lancio reali vanno in un caso con skip condizionato all'assenza di java o spotbugs. `tests/lint.test.cjs`, `tests/lint-tools.test.cjs` e `tests/ruff-lint.test.cjs` si adattano al taglio a multinsieme e a SpotBugs senza togliere asserzioni. Nei test nuovi lo skip è ammesso solo su una riga condizionata (`?`, `if`, `&&` oppure `||`) che nomina lo strumento assente.

## Limiti
- ESLint e Ruff non cambiano comportamento, salvo il taglio della baseline in `lint-backlog.cjs`, che conta le voci come multinsieme per tutti gli analizzatori. Non creare le baseline in `.caronte/lint`. Non modificare `ub-quality.cjs`, che appartiene alla fase 04.
- Non sono ammessi file fuori dall'elenco, né modifiche agli input o agli output delle fasi precedenti, né dipendenze npm nuove.

## Criteri di accettazione
- Passano tutti i test di `node --test tests/spotbugs-lint.test.cjs tests/lint.test.cjs tests/lint-tools.test.cjs tests/ruff-lint.test.cjs tests/lint-compare.test.cjs tests/lint-receipt.test.cjs`, con le firme e i messaggi identici a quelli indicati sopra.
- Il verify della fase esce con 0. Controlla base, file nuovi e modificati, file da non toccare, conteggio dei test, riga Dryer, test, firme e ricevuta `quality-receipt.cjs check .icm/qualita-java/03_spotbugs --tests tests/spotbugs-lint.test.cjs`.

## Criterio di arresto
Fermati quando i test della fase passano e l'handoff è scritto. Se manca uno strumento indispensabile o una firma è in conflitto con la decisione, restituisci `BLOCCATO` con il dato mancante, senza aggirare il verify.

## RT
I test mirati per mutator e ricevuta sono `tests/spotbugs-lint.test.cjs`.
