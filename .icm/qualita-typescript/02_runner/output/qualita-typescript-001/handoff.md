# Handoff 02_runner (qualita-typescript-001)

## Criteri
- `node --test tests/ub-runners.test.cjs tests/ub-runners-grammar.test.cjs`: verde, 19 test, circa 0,8 s.
- Sette export presenti in `.claude/routing/runners.cjs` (più `RUNNER_NAMES`, usato da bail-runner per riconoscere i runner).
- `bail-runner --runner=x a.test.cjs`: exit 2, `runner non registrato: x` (test dedicato).
- `tests/ub-quality.test.cjs` (176 test, con i test di bail-runner esistenti) verde senza modifiche.
- Da fare all'orchestratore: ricevuta, crapper, mutator, suite completa.

## Azioni e motivi
- Aggiunto: `.claude/routing/runners.cjs`, registro in tabella di funzioni con nome; `delivery.cjs` caricato solo per file .ts/.mts/.cts.
- Aggiunto: `parseTestCommand` restituisce `flags` solo per node (esclude `--test`); vitest e jest solo `{runner, tests}`.
- Modificato: `bail-runner.cjs` carica il registro dentro `run` (sostituibile con `deps.registry`), accetta `--runner=` come primo argomento di `run`; senza registro node con soli .js/.cjs/.mjs usa `['--test', file]`, altrimenti exit 2 `registro dei runner non trovato: <percorso>` (C1).
- Scelta: node richiede `--test` come primo token dopo `node`; `formatTestCommand(runner, tests)` non riemette i flag.
- Scelta: versione Node per `nodeTypeScriptFlags` = `typescript: >=22.18 oppure >=23.6`; con 23.0 o 20.0 e file .ts `runArgs` lancia (i prerequisiti lo segnalano prima).
- Aggiunto: due file di test; i finti vitest e jest sono in cartelle temporanee; skip solo `process.platform === 'win32'` sulla stessa riga.
- Modificato: `runners.cjs` legge prefissi, bin, pkg, nomi e flag da `rules.cjs` (spariti VITEST_JS, JEST_JS, REMAP_FLAGS); test: rules.cjs collegato nella copia, caso rules.cjs assente = registro assente, casi per i mutanti nativeTypeScript, status null, rmSync del temporaneo, ENOSPC.

## Prova esaustiva
597870 comandi (9 token, lunghezze 1-6), 7225 accettati, circa 0,7 s. Specifica indipendente a regex, runner unico, andata e ritorno.

## Difetti trovati dalla prova
Nessuno nel codice. Due errori nei miei test (finto vitest in ESM senza `require`, chiamata `coverageArgs` senza root), corretti.

Dryer: 0 coppie toccate, 0 motivate, 112 non toccate, log 10a056f61e8e
