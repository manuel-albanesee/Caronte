# Handoff 03_ruff (qualita-python-001)

Dryer: 5 coppie toccate, 5 motivate, 138 non toccate, log 3bb4828848d3

## Criteri di accettazione
1. Ruff si installa solo da wheel con hash verificati (`pip --require-hashes --no-deps --only-binary=:all:`, manifest con `binSha256`); un binario alterato si rileva con `analizzatore alterato: ruff`. Test in `tests/lint-tools.test.cjs` e `tests/ruff-lint.test.cjs`.
2. Il lint blocca solo i problemi Ruff nuovi rispetto a `.caronte/lint/ruff-baseline.json`, come per ESLint (`lint-compare.cjs`, eccezioni da `ruff-exceptions.json`, testate in `tests/lint-compare.test.cjs`).
3. Ricevuta, backlog e tentativi trattano i due analizzatori separatamente (`quality.lintPython`, registro `analyzers.cjs`).
4. Questo handoff con la riga Dryer. La ricevuta e crapper/mutator restano all'orchestratore.

## Misura vera
`lint.cjs scan` con ruff 0.16.9 in 5 s: 13 problemi in 6 file, 0 alti, 12 medi, 1 basso, scritti in `.caronte/lint/ruff-baseline.json`.

## Verifica
`node --test tests/ruff-lint.test.cjs tests/lint-tools.test.cjs tests/lint-compare.test.cjs tests/eslint-rules.test.cjs tests/lint.test.cjs`: 128 pass, 0 fail, 0 skipped (il test con ruff vero gira).

## Log di azioni e motivi
- ruff-runner.cjs: `toFindings` dà `ruff/syntax-error` sia per `code` null sia per `invalid-syntax`. Motivo: la prova con ruff vero ha trovato che `invalid-syntax` non è null come scritto nella decisione. Test con entrambi i casi.
- lint-tools.cjs `publish` (comune a ESLint e Ruff): prima `renameRetry(part, dir)`; solo se fallisce riusa la cartella finale se valida, altrimenti sposta di lato quella esistente e riprova una volta, rilanciando l'errore se fallisce ancora. Motivo: il mutante M2 del modello TLA+ T01 descriveva ciò che l'installatore di ESLint già in uso faceva (`rmSync` della cartella finale prima del rename): due installazioni insieme potevano lasciarla assente o a metà per un momento. Ora una cartella valida non viene mai spostata, nemmeno per un istante (su Linux il rename su cartella non vuota dà ENOTEMPTY o EEXIST, su Windows EPERM).
- tests/lint-tools.test.cjs: aggiunti due test, la cartella valida non è mai origine di un rename (spia su `fs.renameSync`) e la cartella non valida viene spostata e sostituita. I test di concorrenza esistenti passano senza modifiche e senza assert tolti.
- analyzers.cjs: tolto il campo `name`, uguale a `id`; tolto il suo assert in `tests/ruff-lint.test.cjs`, che verificava solo quell'uguaglianza.
- tests/lint-compare.test.cjs: test con eccezioni lette da un altro file (`exceptions` verso `ruff-exceptions.json`): voce valida, JSON non valido con il nome del file giusto, motivo corto.
- lint-tools.cjs: `install` e `check` senza nome restano solo ESLint, diverso dalla decisione, perché un progetto senza Python non deve ricevere errori. Ruff solo se nominato; JSON senza nome nella forma di prima (un oggetto). Tolte `render`, `results` e il flag `all`.
- Mutator, primo giro: 19 mutanti sopravvissuti in ruff-runner.cjs, lint-tools.cjs e lint.cjs. Aggiunti undici test in coda a `tests/ruff-lint.test.cjs` e `tests/lint.test.cjs`; codice non cambiato.
- Manifest: `tests/attempts-hook`, `tests/eslint-runner` e `tests/kit-static-analysis` restano test da eseguire ma non output, perché la fase non li modifica. `tests/eslint-rules.test.cjs` cambia due righe (registro con due analizzatori) ed è nella ricevuta.

## Duplicazioni toccate e motivi
- f8daeb56208a (lint-receipt / ub-quality): stesso testo di errore nella ricevuta e nella riga di comando; la ricevuta non deve caricare ub-quality.
- cbac21c32e8d (lint-tools.test / ruff-lint.test): aiuto di prova di cinque righe legato alla cli del proprio file.
- dbe4a18516c3 (eslint-runner / ruff-runner): lettura di stdin nei due processi figli autonomi, ognuno si avvia senza l'altro linguaggio.
- 824477b78f23 (lint-backlog / ruff-runner): divisione in gruppi di tre righe; importare lint-backlog caricherebbe tutto l'elenco nel processo figlio.
- 7d691fc46268 (formal-tools.test / ruff-lint.test): aiuto di prova della cli di un altro strumento.
