# Handoff 02_banco (REVIEW_ID 1d45ce01-8d73-461f-a51c-9d3087045710)

## Firme
- `planLive(seed, suite='sintetici', reps=3)`
- `promptFor(id, variant, profile)`: con profilo prompt uguale ad A, senza PTC_HINT
- `claudeArgs(variant, prompt, profile)`: lettura = `--tools Read,Grep,Glob` + `--allowedTools TOOLS[variant]`; bash = nessun `--tools`, `--allowedTools TOOLS[variant],Bash`; `--mcp-config .mcp.json` solo per C
- CLI: `--profile lettura|bash`, `--reps 3..6` (solo con `--profile`); valori non validi danno uscita 2 (`profileError`)

## Campi meta (solo con profilo)
- `meta.profile`, `meta.reps`, `meta.planned = planLive(seed, suite, reps).length`
- `meta.warmup = [{variant, costUsd, exact, discard}]` per A poi C, sul primo caso della suite, scartato dalle righe
- `spentUsd = somma righe + warmup`; in resume profilo, reps e warmup vengono da meta e il warm-up non si ripete

## Invarianza storica
Senza profilo `promptFor`, `claudeArgs`, `planLive` (reps 3), `summaryLines` (profileLines vuoto) e `checkResults` (warmupCost 0, profileReasons vuoto) seguono lo stesso percorso di prima. Verifica con hash a carico dell'orchestratore (verify); test non eseguiti dal worker (nessuna shell).

## Log (Keep a Log)
- Added: `tests/ptc-bench-profile.test.cjs` (test scritti prima del codice).
- Changed: `SUITES.reali.sizes` derivato da `real.CASE_IDS`; `real-cases.cjs` non toccato.
- Added: `profileTools`, `runWarmup`, `profileReasons`, `warmupReasons`, `profileLines`, `costMedianLine`, `profileError`, `spentOf`, `warmupCost`: funzioni piccole per tenere la complessita bassa.
- Motivo: banco equo (stessi prompt e strumenti per A e C) e cache calda grazie al warm-up.
- Added (REVIEW_ID 07517a45-5fea-4fe2-be99-69980226b587): casi reali R6 (require relativi negli hook), R7 (processi e cancellazioni in .claude/), R8 (costante EFFORTS, lookup singolo); `CASE_IDS` = R1..R8, suite reali 48 righe (8x6). Oracoli in `real-cases.cjs` (`oracleR6/R7/R8`), testi in `FORMS` di `live-v3.cjs`; R1-R5 invariati.
- Changed: test aggiornati da 30 a 48 righe e da R1..R5 a R1..R8; fixture con hook, policy.cjs e casi limite (virgolette doppie, require non relativo, duplicati, file senza require, un solo array non vuoto, costante assente/file mancante).
- Mutanti equivalenti in `real-cases.cjs` `frontmatter` (riga 65): `end < 0` -> `end <= 0` (indexOf parte da 1, quindi end non e mai 0) e `end < 0` -> `end < 1` (con end 1 `slice(1,1)` e gia vuoto).
- Added: test per `&&` -> `||` in oracleR7 (file .cjs fuori da .claude e file non .cjs sotto .claude) e per EFFORTS alla riga 1 in oracleR8.
- Changed: `runWarmup` non passa piu `rep` e `position` alla riga finta (`runRow`, `setupProject` e `buildRow` non li usano se non per `rowIdFields`, riga scartata). `block: 0` resta: serve a `rowIdFields` (riga scartata), quindi il mutante `0 -> 1` e equivalente. Restano scenario, size, variant, seed.
- Mutanti equivalenti in `runWarmup` (riga 584): `block: 0 -> 1` (vedi sopra) e l'indice in `s.sizes[s.ids[0]]`, perche i primi due casi hanno la stessa dimensione in entrambe le suite.
- Esito mutator: 51 uccisi, 2 equivalenti.
- Added: test per i mutanti di `costMedianLine` (mediane per caso e variante, costUsd non numerico, n/d), `repsValid` (reps 6), `warmupReasons` (costo 0), `profileLines` (warm-up scartati 0), `profileReasons` (suite reali), `checkResults` (reps 4 accettato, reps 7 -> piano a 3, senza profilo piano a 3) e warm-up sul primo caso (stub con log degli argomenti via `PTC_PROMPT_LOG`).
- Aperto: test, crapper e mutator da eseguire a cura dell'orchestratore.
