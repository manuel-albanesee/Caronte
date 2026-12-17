# Fase 03_qualita: esito dei tool ub-mode sul PoC e correzioni

Comandi dalla root. Misure dell'orchestratore (crapper 2026-12-17, tool in /home/user/unclebob, coverage lcov da `node --test --experimental-test-coverage`):
- crapper su `tools/ptc-poc`: `runTool` CC 8, copertura 50%, CRAP 16.0 (soglia ub-mode: < 10); tutte le altre funzioni CRAP <= 6.
- dryer NON analizza .js/.cjs/.mjs (estensioni: clj, java, go, ts/tsx/mts/cts, rs, py, swift): su file .cjs dice "No source files to analyze".
- crapper richiede `tree-sitter-language-pack<2` (la 2.x non ha `download`); mutator supporta .cjs.
- crapper e dryer lavorano sulla cartella corrente: vanno lanciati dalla radice del progetto, non dalla cartella del tool.

## Da fare (TDD: prima test rosso, poi codice minimo)
1. `tools/ptc-poc/ptc-runner.cjs` + `tests/ptc-poc.test.cjs`: porta `runTool` sotto CRAP 10 aggiungendo test di comportamento per i rami non coperti (tool sconosciuto -> tool_result "Error: tool sconosciuto: <nome>", executor che restituisce un oggetto -> JSON in stringa, executor che lancia, timeout) e, solo se serve, estraendo una funzione. Nessun cambio di comportamento pubblico.
2. `tools/ub-quality/ub-quality.cjs` + `tests/ub-quality.test.cjs`: il piano deve filtrare per tool: dryer riceve solo file con le sue estensioni (.clj .cljc .cljs .cljd .bb .java .go .ts .tsx .mts .cts .rs .py .swift); i file .js/.cjs/.mjs vanno a crapper e mutator ma non a dryer, con una riga "dryer: non supporta <file>". I comandi vanno eseguiti con `cwd` = radice del progetto (percorso assoluto del binario del tool, file relativi alla radice), non con cwd nella cartella del tool; adegua `--run` e `--plan` (il `--plan` stampa `<toolsDir>/<tool> <file...>`). `--check` stampa anche la nota: dopo il clone, nel .venv del tool eseguire `pip install "tree-sitter-language-pack<2"` se compare ImportError su `download`.
3. `.claude/skills/ub-mode/SKILL.md`: nella sezione "Strumenti e adattamenti Caronte" aggiungi una riga con i limiti sopra (dryer non analizza .cjs, cwd, pin). Non toccare il resto.
4. `.icm/mxc-ptc/03_qualita/output/mxc-ptc-001/handoff.md` (log azioni e motivi, rosso->verde).

## Criterio di arresto
Test mirati verdi: `node --test tests/ptc-poc.test.cjs tests/ub-quality.test.cjs`. Non lanciare i tool di qualita' (li rilancia l'orchestratore).
