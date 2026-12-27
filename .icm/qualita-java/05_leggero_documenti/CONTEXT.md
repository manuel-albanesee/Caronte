# 05_leggero_documenti: Percorso leggero per maven e .java di un solo modulo, CI con suite java-quality e SpotBugs, documentazione e previous-files, con prova vera Maven condizionata alla sua presenza.

Questa è una fase della catena `qualita-java-001` (`.icm/qualita-java/run.json`), che dipende da: `04_copertura_ricevuta`. Le fonti sono [decisione](../input/decisione.md), dove prevalgono gli emendamenti E1-E7, e [raccolta](../input/raccolta.md). La base è il commit indicato in [base](../input/base.txt). Tutti i percorsi sono relativi alla root del repository e i comandi si lanciano dalla root.

## Obiettivo
Percorso leggero per maven e .java di un solo modulo, CI con suite java-quality e SpotBugs, documentazione e previous-files, con prova vera Maven condizionata alla sua presenza.

## Input
- Contratto e fonti: `.icm/qualita-java/input/decisione.md`, `.icm/qualita-java/input/raccolta.md` e `.icm/qualita-java/input/base.txt`.
- Riferimenti: gli output delle fasi precedenti, già validati.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) lavora in TDD: prima i test, poi il codice. Scrive solo i file elencati qui sotto e l'handoff `.icm/qualita-java/05_leggero_documenti/output/qualita-java-001/handoff.md`. L'handoff contiene la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, il log delle azioni con i motivi e i mutanti equivalenti motivati.
- Il worker esegue soltanto `node --test tests/light-path-java.test.cjs tests/policy.test.cjs tests/light-path.test.cjs tests/light-admission.test.cjs`.
- L'orchestratore esegue la suite completa, poi crapper (CRAP<10), dryer e mutator su `.claude/routing/policy.cjs`, `.claude/routing/light-path.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/light-path-java.test.cjs tests/policy.test.cjs"`. Scrive inoltre `.icm/qualita-java/05_leggero_documenti/output/quality.json`, `.icm/qualita-java/05_leggero_documenti/output/review.json` e la ricevuta. Il worker non scrive ricevute.

## File esatti
- Da creare: `tests/light-path-java.test.cjs`.
- Da modificare (devono differire dalla base): `.claude/routing/policy.json`, `.claude/routing/policy.cjs`, `.claude/routing/light-path.cjs`, `.github/workflows/tests.yml`, `.claude/routing/CONSEGNA.md`, `GUIDA.md`, `CHANGELOG.md`, `.claude/skills/ub-mode/SKILL.md`, `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`, `docs/confronto-formale.md`, `previous-files.json`, `tests/policy.test.cjs`.
- Test esistenti da far passare, adattabili senza ridurre `assert.` e `test(` e senza aggiungere skip, todo o only: `tests/light-path.test.cjs`, `tests/light-admission.test.cjs`, `tests/policy.test.cjs`.
- Da non toccare: tutti gli altri file. In particolare `.claude/routing/icm.cjs`, `.claude/routing/delivery.cjs`, `.claude/hooks/delegation-context.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.caronte/lint/eslint-exceptions.json`, `install.cjs`, `auto-update.cjs`, `formal/gate.cjs`, `formal/properties.json`, `formal/suites/ts-quality.json`, `formal/suites/py-quality.json`, `formal/ts-quality/properties.json`, `formal/ts-quality/queries.cjs`, `formal/py-quality/properties.json`, `formal/py-quality/queries.cjs`, `tools/static-analysis/eslint-rules.cjs`, `tools/static-analysis/eslint-runner.cjs`, `tools/static-analysis/ruff-rules.cjs`, `tools/static-analysis/ruff-runner.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/routing.test.cjs`.

## Firme e messaggi controllati dal verify
- In `policy.json`, `lightPath.qualityRunners` include `maven` e `lightPath.qualityExt` include `.java`. `policy.cjs` porta gli stessi valori, su una sola riga per ciascuna chiave.
- `light-path.cjs` o `policy.cjs` contiene il messaggio `Modifica a pom.xml o a più moduli Maven: serve la catena ICM`.
- `tests/light-path-java.test.cjs` contiene quel messaggio, `pom.xml`, `.mvn` e una prova vera con `spawnSync` di mvn, con skip condizionato all'assenza di mvn.
- `tests.yml` contiene `formal/gate.cjs --suite formal/suites/java-quality.json`, `formal/gate.cjs --suite formal/suites/py-quality.json`, `lint-tools.cjs install spotbugs` e `setup-java`, con un job Windows (E6).
- `GUIDA.md`, `CHANGELOG.md`, `CONSEGNA.md` e la SKILL di ub-mode nominano Maven e JaCoCo, e `CONSEGNA.md` cita anche `pom.xml`.
- La decisione in docs contiene `spotbugs-baseline.json`, `lintJava` e `4.10.5`. `confronto-formale.md` contiene `java-quality` e `CoverageFreshness`.
- In `previous-files.json`, `sidebarHashes` di CONSEGNA.md e della SKILL di ub-mode aggiunge lo sha256 della versione base (grezza o con CRLF→LF).
- `runners.cjs` esporta `testFileOf(root, test)`, che il percorso leggero (`light-path.cjs`) e `quality-receipt.cjs` usano per ricavare il file di un test del piano. Per un runner diverso da maven restituisce `test.file`. Per maven con `file` uguale a un `pom.xml` restituisce il `.java` della classe in `src/test/java` del modulo, per esempio `b/src/test/java/demo/CalcTest.java` con `{runner:'maven',file:'b/pom.xml',selector:'demo.CalcTest'}`. Con un selettore senza package cerca la classe, per esempio `RootTest` dà `src/test/java/demo/RootTest.java`.

## Test richiesti
In `tests/light-path-java.test.cjs` verifica che sia ammesso un `.java` di un solo modulo e che siano rifiutati `pom.xml`, `.mvn` e più moduli. `tests/policy.test.cjs` si aggiorna senza togliere asserzioni. Nei test nuovi lo skip è ammesso solo su una riga condizionata (`?`, `if`, `&&` oppure `||`) che nomina lo strumento assente.

## Limiti
- Non modificare `rules.cjs`. `runners.cjs` (output della fase 02) e `quality-receipt.cjs` (output della fase 04) ammettono in questa fase solo i ritocchi per `testFileOf` richiesti dal percorso leggero; restano output delle loro fasi e non si aggiungono agli output di questa. A modulo finito l'orchestratore rifà in ordine le ricevute di qualità di 02, 03 e 04, poi quella di questa fase. Nella documentazione descrivi solo ciò che le fasi 01-04 hanno davvero consegnato.
- Non sono ammessi file fuori dall'elenco, salvo i ritocchi a `testFileOf` indicati sopra, né modifiche agli input o ad altri output delle fasi precedenti, né dipendenze npm nuove.

## Criteri di accettazione
- Passano tutti i test di `node --test tests/light-path-java.test.cjs tests/policy.test.cjs tests/light-path.test.cjs tests/light-admission.test.cjs`, con le firme e i messaggi identici a quelli indicati sopra.
- Il verify della fase esce con 0. Controlla base, file nuovi e modificati, file da non toccare, conteggio dei test, riga Dryer, test, firme e ricevuta `quality-receipt.cjs check .icm/qualita-java/05_leggero_documenti --tests tests/light-path-java.test.cjs tests/policy.test.cjs`.

## Criterio di arresto
Fermati quando i test della fase passano e l'handoff è scritto. Se manca uno strumento indispensabile o una firma è in conflitto con la decisione, restituisci `BLOCCATO` con il dato mancante, senza aggirare il verify.

## RT
I test mirati per mutator e ricevuta sono `tests/light-path-java.test.cjs`, `tests/policy.test.cjs`.
