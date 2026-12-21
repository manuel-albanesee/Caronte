# 10_cache - Cache dei risultati per sessione (P3.2)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 6 (P3.2), sezione 8 (T24, T26, T28, T30).
- `.icm/ptc-v3/09_handle/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/cache.cjs`, `tests/ptc-cache.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-mcp-server.cjs`, `tools/ptc-local/ptc-local.cjs` (interruttore e versione del runner nella chiave), `tools/ptc-local/handles.cjs` (impronte condivise), `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-handles.test.cjs`, `tests/ptc-mcp-server.test.cjs` (solo per estendere la guardia sulle chiavi `process.env` ammesse nel sorgente del server MCP da `['CARONTE_PTC_HANDLES']` a `['CARONTE_PTC_HANDLES','CARONTE_PTC_CACHE']`, lette entrambe solo nel ramo `require.main`).
- Handoff: `.icm/ptc-v3/10_cache/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. Se la cache richiede un nuovo tool MCP o un nome diverso, le modifiche ai file di controllo sono descritte in `.icm/ptc-v3/CONTROL_FILES.md` e le esegue il coordinatore.

## Processo
1. Cache in memoria per sessione; nessuna persistenza su disco.
2. Chiave: radice reale, worktree, dominio di autorizzazione, versione del runner e revisione della ricetta, argomenti canonici, limiti, impronte di contenuto dei file (non solo mtime o HEAD); l'insieme dei file viene ricalcolato per ogni glob a ogni richiesta (file aggiunto -> miss).
3. Interruttore indipendente da quello degli handle, disattivo per default.
4. Misura nel test o nell'handoff del costo della verifica delle impronte rispetto alla scansione completa.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/10_cache/output/ptc-v3-001/handoff.md` con la misura.

## Verifica
`node --test --test-concurrency=1 tests/ptc-cache.test.cjs tests/ptc-handles.test.cjs tests/ptc-mcp-server.test.cjs`

## Criteri di accettazione
- T24, T26, T28, T30 coperti con titolo che inizia con l'ID.
- Modifica di contenuto con mtime invariato -> miss; permessi diversi -> chiavi diverse.
- La persistenza resta esclusa; se l'handoff propone di introdurla, serve un beneficio misurato e una decisione separata.
