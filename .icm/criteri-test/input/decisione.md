# Decisione: criteri di accettazione legati a test veri (decisione-opus, 27/12/2026)

I criteri si legano a ID di test già nel piano (`file#selettore`). Caronte calcola l'esito: riusa il verde di `check` e aggiunge una sola esecuzione alla baseline, in cache. Il resoconto del worker non conta per i criteri legati.

1. Formato (`plan`, `testId`): `{id, description, tests:["test/x.test.cjs#nome"], expect:"red-green"|"green-green"|"green"}` oppure `{id, description, untestable:"motivo"}`. Un criterio senza `tests` né `untestable` resta come oggi. Messaggi esatti:
 - `Criterio <id>: indica tests oppure untestable, non entrambi.`
 - `Criterio <id>: untestable richiede un motivo non vuoto.`
 - `Criterio <id>: tests deve elencare ID di test del piano (file#selettore).`
 - `Criterio <id>: test sconosciuto <testId>.`
 - `Criterio <id>: expect deve essere red-green, green-green o green.`
 - `Criterio <id>: red-green richiede un test con selettore.`
 - `Criterio <id>: prova rossa non disponibile per <runner>: usa expect green.`
 - `Test <testId>: legato a criteri red-green e green-green insieme.`
2. Prova rossa in `check`, solo se tutto è verde. Copia senza `git worktree`: export di HEAD con indice temporaneo (GIT_INDEX_FILE, read-tree, checkout-index -a) in `mkdtemp(caronte-red-)`; contenuto corrente dei tracciati modificati fuori dal piano; contenuto alla baseline dei `spec.files`; contenuto corrente dei soli file di test legati; `node_modules` collegato con junction. Pulizia in finally: prima unlink del junction, poi rmSync. Limite 300 s per test, totale CARONTE_RED_BUDGET_MS = 600000. Cache per (runner, testId, digest comando, digest file di test).
 Errore di caricamento alla base: vale come rosso solo se il log nomina un file di `spec.files` che non è un test; un pacchetto mancante no.
3. Classi della base: assertion, load-attributed, load-env, pass, no-match, timeout. red-green soddisfatto = dopo verde e base assertion o load-attributed; base pass → `non soddisfatto: test già verde alla baseline`; altri → `non verificato: rosso non attribuibile`. green-green = verdi entrambi con ran>=1, altrimenti `non soddisfatto: test non verde alla baseline (non è un refactoring)`. green → `soddisfatto-solo-verde`. untestable → resoconto del worker con motivo. Ricevuta mancante o vecchia → `non verificato`. Review: `blocked` se un criterio calcolato non è soddisfatto; `proven-pending-coordinator-review` se tutti provati. Il resoconto del worker compare come `workerClaim`.
4. `<state>/<id>/red.json` {baseline, testDigest, results:[{testId, runner, kind, exitCode, ran, log, attributedTo, key}], ranAt}; fresca solo se baseline, testDigest e chiavi coincidono. `reviewBinding` riceve `redDigest`.
5. Modulo `.claude/routing/criteria-proof.cjs` con dipendenze iniettate: validateCriteria(spec,testIdOf), linkedTests(spec,testIdOf), buildBase(repo,spec,links,{git,tmpRoot}), classifyBase(test,run,planFiles), proveRed(repo,spec,{runTest,git,tree,budgetMs,now}), redFreshness(repo,spec,receipt,tree), computeCriteria(spec,checkReceipt,redReceipt,handoff,freshness). Circa 8 righe di aggancio in delivery.cjs. Niente in telemetry, policy, icm, autopilot.
6. Ora: node, vitest, jest, pytest. Rimandati (solo expect green): dotnet, maven, gradle.
7. TLA+: accettato ⇒ prova rossa del test corrente (mutante: togliere il confronto testDigest). Z3: tabella di computeCriteria (mutante: load-env accettato come rosso); se la tabella è piccola basta il test esaustivo.
8. Fasi: F1 formato; F2 prova rossa; F3 esito, review, isolamento, modelli.
9. Prove prima: P0 `tree(root, files)` completo o parziale; P1 TAP di node su errore di caricamento con --test-name-pattern; P2 junction su Windows; P3 pip -e, workspace npm, conftest.
Test di accettazione più utile: il worker scrive un test rosso, poi lo sostituisce con assert.ok(true) e rilancia check → prova rossa vecchia, base rieseguita verde, criterio non soddisfatto, review blocked.

## Prove fatte (27/12/2026, Node 22.24) e correzioni: prevalgono
- P0: `tree(root, files)` produce un tree con i SOLI file del piano. Contenuto alla baseline: `git show <baseline>:<file>`; un file assente lì va cancellato dalla copia. Il resto della copia viene da HEAD più il contenuto corrente dei tracciati modificati fuori dal piano.
- P1: con errore di caricamento il TAP dà `not ok 1 - <file di test>` (nome del file, non del selettore), exit 1 e in testa righe `# Error: Cannot find module './nuovo.cjs'` oppure `# SyntaxError: The requested module './v.mjs' does not provide an export named 'x'`. Con asserzione fallita: `not ok N - <selettore>` e `code: 'ERR_ASSERTION'`. Un errore a runtime dentro il test (per esempio `TypeError: m.x is not a function`, CommonJS senza export) dà `not ok N - <selettore>` con altro code: vale come rosso, classe `assertion`, perché il test è stato eseguito ed è fallito.
- Filtro senza corrispondenze: `# pass 1` ma anche una riga `1..0`, già riconosciuta da NO_MATCHES.node. Nessun difetto lì.
- export di HEAD del repository Caronte con checkout-index: 0,26 s, 34 MB su Linux.
- P2 (junction su Windows) e P3 (pip -e, workspace): non provate qui; P2 la prova la CI con un test sulla pulizia che controlla che `node_modules` resti intatto; P3 è un limite documentato (un falso verde alla base blocca, non accetta).
- Un cambiamento al titolo: `soddisfatto-solo-verde` conta come soddisfatto ma la review lo mostra come tale.
