# Handoff fase 03_metriche (bench-kit-001)

## Esito
Moduli deterministici consegnati con TDD nell'ordine verdict, quality, review, calibration, handoff. 42 test verdi in meno di un secondo (`node --test` sui tre file). Contratto del verify (CONTEXT.md, "Casi che il verify asserisce") controllato con `node -e`; killRate prende l'array dei risultati (`[{red:true},...]`), non due numeri. Mutator e crapper sono dell'orchestratore: 161/161 mutanti uccisi, CRAP massimo 7 (dato riferito dal coordinatore).

File: tools/caronte-bench/verdict.cjs, quality.cjs, review.cjs, calibration.json; tests/caronte-bench-verdict.test.cjs, caronte-bench-metrics.test.cjs, caronte-bench-review.test.cjs.

## Criteri
- C1 "Le asserzioni del verify di 03 passano: run.json:102": soddisfatto. Evidenza: asserzioni del contratto eseguite con node -e (point 0.5, B-C -0.8, noisePairs, labelFor, 8 casi decide, validateReview, calibrationPassed, outOfScope, no live-v3) e test verdi. Nota: la prima prova manuale ha usato killRate con la forma sbagliata (numeri); con l'array dei risultati vale 0.75, coperto dal test.
- C2 "decide applica le regole come al punto 2 e ogni verdetto ha reasons non vuote": soddisfatto. Tutte le soglie vengono da `rule`; test che cambia ciascuna delle 8 soglie in una copia della regola e vede cambiare il verdetto; test sulle reasons non vuote e senza numeri fissi.
- C3 "bootstrapPaired ricampiona i task con tutti i loro record ed è deterministico per seed": soddisfatto. Test su determinismo, seed diversi, lo/hi esatti confrontati con un calcolo indipendente (mulberry32 + percentile, due valori di ci) e numero di chiamate di statFn = iterations + 1.
- C4 "Il prompt cieco non contiene nomi di braccio né termini del kit; il revisore deve rispondere con il JSON della griglia": soddisfatto. Test con revisore che cattura i prompt: nessun criterion, defect, better; meta solo {id, kind}; anonymizeDiff scarta .icm, .claude, CLAUDE*.md, AGENTS.md e sostituisce i termini del kit.
- C5 "calibration.json: 8 coppie e 8 retest, senza results o passed, senza file o domini di T1..T8 e senza identificativi di modello": soddisfatto. Test di schema, better alternato a/b, assenza di nomi/domini T1..T8 e id di modello, controllo strutturale degli hunk (conteggi @@ coerenti con le righe), goal di P8 esatto.
- C6 "I tre test durano pochi secondi in totale; nessuna rete, nessuna sessione claude; i percorsi usano path.join": soddisfatto in locale (Node 22, ~0,1 s, nessuna rete né sessione claude, path.join e __dirname). Windows e Node 24: non verificato, solo CI.
- C7 "Nessun modulo contiene la stringa live-v3; CRAP sotto 10 per ogni funzione": soddisfatto. Test di assenza di live-v3 nei tre moduli; CRAP massimo 7 e mutanti 161/161 secondo la verifica del coordinatore (non rieseguita da me dopo l'ultima modifica oltre al mutator su review/quality/verdict, tutti 100%).

## API pubblica per la fase 04
verdict.cjs
- `bootstrapPaired(records, statFn, {iterations, seed, ci=0.95}) -> {point, lo, hi}`; record con `task`; ricampiona task interi; repliche non finite scartate; point = statFn(records) o null; records vuoto -> tutti null; record senza task -> TypeError.
- `filterPairs(records, comparison, rule)`; confronto ignoto -> Error. `noisePairs(records, rule)`. `labelFor(comparison, rule) -> 'indicazione'|'verdetto'`.
- `decide(summary, rule) -> {verdict: 'veto'|'piu-costo-piu-qualita'|'stessa-qualita-migliore'|'non dimostrato', reasons: string[]}`; summary: `{correctnessPp, regressions, reviewPoints, mutantsPp, costPerSuccessPct}`, ciascuno `{point, lo, hi}`; rule = decisionRule del protocollo.

quality.cjs
- `outOfScope(changed, allowed)`, `killRate(results)` (frazione di `red===true`, null se vuoto), `diffLines(a,b)`, `diffSize(beforeMap, afterMap)`, `diffRatio(session, reference)`, `namespaceOf(rel)`, `maxCrap(entries, files)`, `deltaCrap`, `parseDryer(text)`, `dryerScore(text)`, `deltaDryer`. Valori mancanti -> null.

review.cjs
- `GRID` (congelata), `validateReview(x) -> {ok,total,errors}`, `calibrationPassed({correct,agreement}, thresholds)`, `anonymizeDiff(diff)`, `buildBlindPrompt({goal,diff})`, `parseReview(text)`.
- `calibrate(cal, reviewer, thresholds) -> {correct, agreement, passed, invalid}`; `reviewer(prompt, {id, kind})` sincrono (se restituisce una promise: TypeError). `thresholds` = review.calibration del protocollo (maxDelta da qui).

calibration.json: `{version, grid, scale, maxDelta, pairs:[{id,goal,criterion,defect,better,a:{diff},b:{diff}}], retest:[{id,goal,diff}]}`.

## Scelte e motivi
- Correzioni di formato verificate dal coordinatore: dryer stampa `score=1.00` (stdout) e `:score 1.0` (edn), parseDryer accetta `score=` o `score ` ; crapper deriva il namespace senza `src/` (src/a.ts -> a; tools/x/y.cjs -> tools.x.y).
- Confini del veto: correttezza stretta `<`, regressioni `>`, review e mutanti `<=`; gli altri confronti `<=`/`>=` come da disegno; la valutazione usa la stima puntuale.
- bootstrapPaired scarta le repliche non finite; un costo NaN/null disattiva solo i rami di costo.
- diffLines ignora solo il newline finale.
- retest: differenza massima da `thresholds.maxDelta`, non da `cal.maxDelta` (provato da test).
- calibrate restituisce in più `invalid` (risposte non valide); pari o risposta non valida contano come errore.
- Diff di calibrazione generati con `diff -u`: conteggi degli hunk corretti per costruzione e verificati nel test.
- Nessun modello nominato; calibrazione solo preparata e provata con revisori finti.

## Mutanti equivalenti
Nessuno: tutti uccisi. Dove un controllo era superfluo (parseReview) è stato semplificato (`a < 0 || b < 0`) e il messaggio fissato da test.

## Punti aperti
- Windows e Node 24: solo CI.
- La calibrazione reale con un revisore vero non è stata eseguita (fase successiva).
- La fase 04 deve passare a `calibrate` le soglie del protocollo e un revisore sincrono.
