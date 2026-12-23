# 03_metriche — qualità, revisione cieca e verdetto

ROUTING: sviluppo · profilo implementazione-sonnet (Sonnet 5.5, effort medium). CAPABILITY: write sui soli output elencati.

## Obiettivo
Calcolare le metriche e il verdetto solo con script deterministici, e preparare (senza eseguirla) la calibrazione del revisore.

## Input
- protocol.json di 01, `.icm/bench-kit/input/disegno.md`
- `tools/caronte-bench/tasks.cjs`
- `tools/ptc-bench/metrics-v3.cjs`, `tools/ptc-bench/scenarios-v3.cjs`: solo riferimento. Si possono riusare `percentile`, `mulberry32`, `mix` e `hashStr` copiandone la logica oppure con `require` da scenarios/metrics, mai da live-v3.
- prerequisiti ub-quality e quality-receipt

## Output
- `tools/caronte-bench/quality.cjs`: `outOfScope(changed, allowed)` restituisce i file cambiati fuori dal perimetro; `killRate(results)` restituisce la quota di `{red:true}`; delta CRAP e dryer dai report di ub-quality; dimensione del diff.
- `tools/caronte-bench/review.cjs`:
  - `GRID` uguale a `protocol.review.grid`;
  - `validateReview({scores, notes})` restituisce `{ok, total}`: ogni criterio della griglia presente, intero in [0,2], totale come somma;
  - `calibrationPassed({correct, agreement}, thresholds)` vale vero se correct >= minCorrect e agreement >= minAgreement;
  - prompt cieco del revisore: niente nome del braccio, diff anonimizzato.
- `tools/caronte-bench/verdict.cjs`:
  - `bootstrapPaired(records, statFn, {iterations, seed})` restituisce `{point, lo, hi}`. È bootstrap appaiato per task, deterministico (PRNG con seed), IC al 95%, e point è statFn sui dati originali.
  - `decide(summary, rule)` restituisce `{verdict, reasons}`. Applica il veto sulla stima puntuale, poi più costo più qualità, poi stessa qualità migliore, altrimenti "non dimostrato". `summary` ha `correctnessPp`, `regressions`, `reviewPoints`, `mutantsPp` e `costPerSuccessPct`, ciascuno `{point, lo, hi}`. Il costo oltre 2x (+100%) esclude "piu-costo-piu-qualita".
  - `filterPairs(records, comparison, decisionRule)`: restituisce i record dei lavori in `decisionRule.taskSets[comparison]`, nell'ordine dei record. C-A e B-A usano tutti gli 8 lavori, B-C solo i 5 lavori leggeri (T1, T2, T3, T4, T6).
  - `noisePairs(records, decisionRule)`: restituisce i record dei lavori in `decisionRule.noiseControl.tasks` (T5, T7, T8), per il controllo di rumore B-C riportato a parte e senza verdetto.
  - `labelFor(comparison, decisionRule)`: `"indicazione"` se il confronto è in `decisionRule.indicative` (B-C), altrimenti `"verdetto"`.
  - Nuovo modulo perché `bootstrapCI` di metrics-v3 non è generico (correzione al disegno).
- `tools/caronte-bench/calibration.json`: 8 coppie con risposta attesa e 8 diff di retest. Nessuna chiave `results` o `passed`: l'esecuzione costa e si fa in 06.
- `tests/caronte-bench-metrics.test.cjs`, `tests/caronte-bench-review.test.cjs`, `tests/caronte-bench-verdict.test.cjs`. La calibrazione si testa con un revisore stub, senza sessioni Claude.
- `.icm/bench-kit/03_metriche/output/quality.json`, `review.json` e `output/bench-kit-001/handoff.md`

## Casi che il verify asserisce
- `bootstrapPaired`: d = i-3 su 8 task (T1..T8), media, point 0.5, deterministico.
- `filterPairs`: C-A e B-A restituiscono gli 8 lavori, B-C restituisce `taskSets["B-C"]` del protocollo; `bootstrapPaired` sul filtro B-C dà point -0.8 (media di -3, -2, -1, 0, 2).
- `noisePairs` restituisce `noiseControl.tasks` del protocollo.
- `labelFor`: B-C → `indicazione`, C-A e B-A → `verdetto`.
- `decide` (gli altri campi neutri):
  - correttezza -10 → veto;
  - regressioni +1 → veto;
  - review -1 → veto;
  - review +2 [0.5,3.5] con costo +50% → piu-costo-piu-qualita;
  - lo stesso con costo +150% → non dimostrato;
  - costo per successo -40% [-60,-20] → stessa-qualita-migliore;
  - correttezza +40 [10,70] → stessa-qualita-migliore;
  - tutto neutro → non dimostrato.
- `validateReview`: tutti 2 → ok, totale 10; un 3 → non ok; criteri mancanti → non ok.
- `calibrationPassed`: (7, 0.8) passa; (6, 1) e (8, 0.75) no.
- `outOfScope(['src/a.ts','src/x.ts'], ['src/a.ts'])` restituisce `['src/x.ts']`; `killRate` di 3 su 4 vale 0.75.
- I tre moduli non contengono la stringa `live-v3`.

## Prerequisiti (autopilota-001)
`.claude/routing/quality-receipt.cjs` e l'opzione `--receipt` di `tools/ub-quality/ub-quality.cjs` non esistono ancora: li crea il run autopilota-001, che deve chiudersi prima. Finché mancano, il gate di questa fase resta non pronto (input assente) e il verify fallisce con "prerequisito di autopilota-001 assente".

## Qualità (ub-mode, obbligatoria prima del check)
1. Worker: TDD, eseguendo solo i test mirati della fase.
2. Orchestratore: legge il diff dei file della fase, poi esegue `node .claude/routing/quality-receipt.cjs review <dir-fase> <file...>`.
3. Orchestratore: esegue `node tools/ub-quality/ub-quality.cjs --run --receipt` sui soli file di codice della fase, con i test mirati come test command, `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` per il mutator, CRAP<10 e sopravvissuti uccisi oppure motivati come equivalenti nell'handoff.
4. Il verify esegue per primo `node .claude/routing/quality-receipt.cjs check .icm/bench-kit/03_metriche --tests tests/caronte-bench-metrics.test.cjs tests/caronte-bench-review.test.cjs tests/caronte-bench-verdict.test.cjs` (CLI di autopilota-001: `check <dir-fase> --tests <file...>`, con i test mirati della fase, che devono coincidere con quelli del testCommand di quality.json) e poi le asserzioni specifiche della fase.
I test devono funzionare con root su symlink: fixture in directory temporanee e `cpSync(..., {dereference:true})`.
Requisiti CI (ubuntu e windows, Node 22 e 24): niente rete, niente sessioni Claude, percorsi con `path.join`.

Nota (risolta): il controllo statico dell'autopilota accetta un verify `node -e` che esegue `quality-receipt.cjs check` sulla directory della fase. Il verify di questa fase è un wrapper di questo tipo: invoca la ricevuta con `--tests` e poi aggiunge le asserzioni della fase.

## Arresto
Verify verde con ricevuta valida.
