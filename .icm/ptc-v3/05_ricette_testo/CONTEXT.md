# 05_ricette_testo - Ricette testuali del catalogo (P1.2)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 4, tabella P1.2 (catalogo di 14 ricette con caso minimo di accettazione, righe ~184-199).
- `.icm/ptc-v3/04_grep_rank/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/text-recipes.cjs` (implementazioni delle ricette testuali, se non stanno in `recipes.cjs`), `tests/ptc-recipes-text.test.cjs`.
- Esistenti: `tools/ptc-local/recipes.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/grep-reduce.cjs`, `tools/ptc-local/coverage.cjs`, `tools/ptc-local/ptc-local.cjs`, `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-recipe-grep-rank.test.cjs`, `tests/ptc-local.test.cjs` (solo allineamento, senza indebolire asserzioni).
- Handoff: `.icm/ptc-v3/05_ricette_testo/output/ptc-v3-001/handoff.md`.
- Nessun altro modulo nuovo: questo elenco coincide con gli `outputs` della fase nel manifest e il piano di consegna non puo elencare altri file. File di controllo: vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. Ricette: `grep_count`, `multi_grep`, `file_headers`, `file_sections`, `file_stats`, `log_summary`.
2. Per ciascuna: schema degli argomenti chiuso, espansione o riduzione con i controlli del runner, output `{data, meta}`, propagazione della completezza (`E_INCOMPLETE` per aggregati su dati troncati).
3. Un test per il caso minimo della tabella del piano per ogni ricetta, piu un caso di argomenti non validi.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e handoff `.icm/ptc-v3/05_ricette_testo/output/ptc-v3-001/handoff.md`.

## Verifica
`node --test --test-concurrency=1 tests/ptc-recipes-text.test.cjs tests/ptc-recipe-grep-rank.test.cjs tests/ptc-local.test.cjs`

## Criteri di accettazione
- Sei ricette registrate, ognuna con il caso minimo del piano verde.
- Nessuna ricetta estende i permessi del runner (stessa validazione dei percorsi).
- Il test fallisce se una delle sei ricette manca dal registro.
