# Decisione PR 5 (decisione-opus, 26/12/2026): divisione di enforceWorker e review in delivery.cjs
Nessun cambio di comportamento. Una fase ICM. File di produzione: solo .claude/routing/delivery.cjs (lo scrive l'orchestratore: file riservato; distribuito, quindi hash precedente in previous-files.json, sidebarHashes).
enforceWorker diventa un dispatcher:
- routeSpecialProfile(root, event) -> boolean: chain, architect, web, PTC, profilo web;
- toolClass(event, strict) -> 'skip' | 'strict' | 'grant';
- resolveAssignment(root, event, strict) -> {repo, grant, spec, shell} | null: null nel ramo eccFull; ordine dei dinieghi invariato;
- checkRemoveCommand, checkTestCommand, checkIsolatedEdit, checkDirectEdit;
- bindWorker(repo, grant, event): unico punto di scrittura, ultimo passo (innesto della PR 7).
review:
- rejectIsolated; reviewDirect(repo, spec, dir); testEvidenceFrom; nextCheckFor(checks, spec); attachCriteria(result, spec, dir, checks); releaseGrant(repo, id, current, changed, checks): prima si scrive review.json, poi si rilascia active.json.
Prova di equivalenza: tests/delivery-equivalence.test.cjs con fixture golden tests/fixtures/delivery-golden.json generata dalla versione di base di delivery.cjs (generatore tests/fixtures/delivery-golden-generate.cjs, funzione evaluate comune): matrice tool (Write, Edit, Bash check, Bash remove, Bash altro, Read, Monitor, mcp__x__y, WebFetch, mcp__ptc__ptc_run) x agent_type (profilo del kit, catena, architetto, web, estraneo) x strict x ECC completo x grant (assente, aperto, legato a sé, legato ad altri, di altra sessione) x percorso (dentro, fuori, mancante, notebook_path); più review nei casi: senza test, test assenti, pass, fail, obsoleti, criteri assenti, soddisfatti, non soddisfatti, handoff mancante, diff vuoto. Si confrontano messaggio o esito, active.json dopo la chiamata e review.json normalizzato (id, percorsi temporanei e date sostituiti).
Le suite esistenti (isolation-candidate, isolation-wiring, isolated-delivery, attempts-hook, policy, delivery-node-ts) non cambiano. R1, R2a, R2b restano aperti.
Criteri: CRAP sotto 10 per ogni funzione toccata; mutator senza sopravvissuti non motivati sulle funzioni toccate.
