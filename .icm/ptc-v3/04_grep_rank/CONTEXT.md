# 04_grep_rank - Registro ricette, compilatore e grep_rank (P1.1, P1 analisi)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 4 (P1.1: moduli `recipes.cjs`, `compile-recipe.cjs`, `coverage.cjs`, `grep-reduce.cjs`; `limit` intero 1-100, default 10, senza conversione da stringa; output atteso di grep_rank), sezione 8 (T04-T07).
- `.icm/ptc-v3/input/analisi-integrale-estratto.md`: P1 riduzione dello schema MCP con misura dei byte di `tools/list` prima e dopo; P1 output compatto `data/meta`.
- `.icm/ptc-v3/03_telemetria/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/recipes.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/grep-reduce.cjs`, `tests/ptc-recipe-grep-rank.test.cjs`, `tests/ptc-mcp-schema.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/ptc-mcp-server.cjs` (`ptc_run` ~22, `ptc_validate` ~33, `callTool` ~58), `tools/ptc-local/coverage.cjs` (propagazione della completezza nel riduttore), `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-rank.test.cjs`, `tests/ptc-mcp-server.test.cjs`, `tests/ptc-local.test.cjs` (allineamento al nuovo schema e al formato `{data, meta}`, senza indebolire asserzioni).
- Handoff: `.icm/ptc-v3/04_grep_rank/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. File di controllo: se cambiano i nomi dei tool MCP o se ne aggiungono, vedi `.icm/ptc-v3/CONTROL_FILES.md` (fuori perimetro della fase).

## Processo
1. `recipes.cjs`: registro statico versionato (id, revisione, schema degli argomenti, descrizione breve).
2. `compile-recipe.cjs`: input `{recipe, args}` mutuamente esclusivo con `steps`; chiavi sconosciute rifiutate; espansione in un piano v1 validato prima di qualsiasi I/O; `limit` intero 1-100 (stringa `"10"` rifiutata con `E_SCHEMA`).
3. `grep-reduce.cjs`: conteggio delle righe corrispondenti per file durante la scansione, con gli stessi controlli di percorso, limiti e completezza del runner (riusa `coverage.cjs`).
4. Ricetta `grep_rank`: output `{"data":[["src/a.txt",1001],["src/b.txt",1]],"meta":{"unit":"matchingLines","complete":true,"filesScanned":2,"excluded":0,"truncated":false}}` sul corpus del piano; incompletezza -> `E_INCOMPLETE` come per i piani.
5. Schema MCP ridotto: descrizioni e schema di `tools/list` compattati; il test misura i byte prima (valore registrato come costante nel test) e dopo e fallisce se non diminuiscono; i piani v1 restano accettati.
6. T04-T07 e parita tra ricetta e piano equivalente sui casi T08-T11.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/04_grep_rank/output/ptc-v3-001/handoff.md` con byte di `tools/list` prima e dopo.

## Verifica
`node --test --test-concurrency=1 tests/ptc-recipe-grep-rank.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-rank.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-local.test.cjs`

## Criteri di accettazione
- Output esatto del piano sul corpus di riferimento; risultato identico tra ricetta e piano v1 equivalente.
- Nessun I/O prima della validazione completa.
- Riduzione dei byte di `tools/list` misurata e asserita.
- I nuovi moduli stanno sotto `tools/ptc-local/` (distribuiti dall'installer); nessuna fixture sotto quella cartella.
