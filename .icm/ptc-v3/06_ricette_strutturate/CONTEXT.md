# 06_ricette_strutturate - Ricette strutturate del catalogo (P1.2)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 4, tabella P1.2.
- `.icm/ptc-v3/05_ricette_testo/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/structured-recipes.cjs` (implementazioni delle sette ricette), `tools/ptc-local/js-deps.cjs` (parser statico per `symbol_refs` e `dependency_scan`), `tests/ptc-recipes-structured.test.cjs`.
- Esistenti: `tools/ptc-local/recipes.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/text-recipes.cjs`, `tools/ptc-local/coverage.cjs`, `tools/ptc-local/ptc-local.cjs`, `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-recipes-text.test.cjs`, `tests/ptc-recipe-grep-rank.test.cjs` (solo allineamento, senza indebolire asserzioni).
- Handoff: `.icm/ptc-v3/06_ricette_strutturate/output/ptc-v3-001/handoff.md`.
- Nessun altro modulo nuovo: questo elenco coincide con gli `outputs` della fase nel manifest e il piano di consegna non puo elencare altri file. File di controllo: vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. Ricette: `json_extract`, `config_compare`, `icm_summary`, `duplicate_detection`, `project_inventory`, `symbol_refs`, `dependency_scan`.
2. `symbol_refs` e `dependency_scan`: linguaggi dichiarati (JavaScript, CommonJS, ESM); riferimenti testuali distinti da quelli semantici; `import()` e `require` con argomento non letterale riportati come irrisolti, mai omessi.
3. Parsing senza valutazione dinamica (niente `eval`, `Function`, `require` dei file analizzati); JSON non valido riportato come errore per file.
4. Un test per il caso minimo della tabella del piano per ogni ricetta, piu un caso di errore.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e handoff `.icm/ptc-v3/06_ricette_strutturate/output/ptc-v3-001/handoff.md` (copertura del catalogo: 14 ricette).

## Verifica
`node --test --test-concurrency=1 tests/ptc-recipes-structured.test.cjs tests/ptc-recipes-text.test.cjs tests/ptc-recipe-grep-rank.test.cjs`

## Criteri di accettazione
- Sette ricette registrate con il caso minimo del piano verde; il registro contiene le 14 ricette del catalogo (asserito dal test).
- Nessuna valutazione dinamica di codice letto.
