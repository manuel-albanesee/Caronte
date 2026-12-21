# 09_handle - Handle locali alla sessione (P3.1)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 6 (P3.1: 8 handle per sessione, 8 MiB, TTL 5 minuti), sezione 8 (T24, T25).
- `.icm/ptc-v3/08_router/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/handles.cjs`, `tests/ptc-handles.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-mcp-server.cjs`, `tools/ptc-local/ptc-local.cjs` (rifiuto di `store:true` nella CLI), `tools/ptc-local/compile-recipe.cjs` (campo `store` nell'involucro della ricetta), `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-mcp-server.test.cjs`.
- Handoff: `.icm/ptc-v3/09_handle/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. Se gli handle richiedono un nuovo tool MCP o un nome diverso, le modifiche ai file di controllo sono descritte in `.icm/ptc-v3/CONTROL_FILES.md` e le esegue il coordinatore.

## Processo
1. Store nel processo del server MCP: massimo 8 handle per sessione, 8 MiB totali, TTL 5 minuti di inattivita, espulsione LRU; orologio iniettabile nei test.
2. ID opachi casuali (crypto), legati a progetto, worktree, sessione, permessi, revisione della ricetta e impronte degli input.
3. Solo risultati completi sono memorizzabili; modifica di un input -> handle invalido.
4. Sessione estranea e ID inesistente producono lo stesso messaggio (T25).
5. `store:true` nella CLI monouso -> errore esplicito.
6. Interruttore indipendente, disattivo per default.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/09_handle/output/ptc-v3-001/handoff.md`.

## Verifica
`node --test --test-concurrency=1 tests/ptc-handles.test.cjs tests/ptc-mcp-server.test.cjs`

## Criteri di accettazione
- Limiti 8/8 MiB/5 minuti asseriti con orologio finto; LRU verificato.
- T25 e la parte handle di T24 coperti.
- Con interruttore spento il server si comporta come prima.
