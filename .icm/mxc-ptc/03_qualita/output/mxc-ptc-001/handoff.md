# Handoff 03_qualita (mxc-ptc-001)

## Rosso -> verde
- Rosso: aggiunti 3 test runTool (tests/ptc-poc.test.cjs) e 4 test/riscritture ub-quality (piano per estensione dryer, percorso assoluto, cwd radice con --run, nota pin). Primo giro: 14 pass, 9 fail.
- Verde: `node --test tests/ptc-poc.test.cjs tests/ub-quality.test.cjs` tutti passati (vedi conteggi nel riepilogo).

## Log azioni e motivi
1. ptc-runner.cjs: runTool scomposto in toContent, errorContent, execute (try/catch sostituito da .catch); comportamento invariato, CC di runTool ridotta. runTool aggiunto agli export per testarlo direttamente.
2. ub-quality.cjs: buildPlan filtra dryer per DRYER_EXT, produce `notes` "dryer: non supporta <file>", comandi con `bin` assoluto e `cwd` = radice progetto (param `root`, default due livelli sopra il wrapper); --plan stampa `<toolsDir>/<tool> <file...>`; --run usa bin/cwd; --check stampa la nota sul pin `tree-sitter-language-pack<2`.
3. Test: aggiornati i test --plan al nuovo formato; nota: `.clj` non e' in SUPPORTED del wrapper (invariato), quindi non e' usato nei test del piano.
4. SKILL.md: aggiunta riga 6 nella sezione "Strumenti e adattamenti Caronte".

## Non eseguito
crapper/dryer/mutator e suite completa: spettano all'orchestratore.
