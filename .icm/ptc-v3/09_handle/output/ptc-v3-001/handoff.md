# Handoff fase 09_handle

## Azioni e motivi
- handles.cjs: store puro (8 handle, 8 MiB, TTL 5 min, LRU, legame a 5 campi, impronta sha256), orologio e ID iniettati.
- compile-recipe.cjs: `store:true` solo nell'involucro, escluso da args e piano espanso (hash invariati).
- ptc-local.cjs: tracciamento file letti, `fingerprintOf`, rifiuto di `store:true` senza `opts.handles` prima di ogni lettura, `EXIT.E_LIMIT=4`.
- ptc-mcp-server.cjs: `createSession`, operazioni get/slice/release nel parametro `plan`, clear alla chiusura, `CARONTE_PTC_HANDLES` letta solo nel ramo main.
- Contratto: sezione 13.6.

## Mappa test-criterio
- tests/ptc-handles.test.cjs: C0-C4 (costanti, 8/9 handle, 8388608/8388609 byte, TTL 299999/300000, legame, stale una volta, clear, ID).
- tests/ptc-mcp-server.test.cjs: C5-C7 (store/get/slice/release, interruttore spento, sessione estranea, stale, hash invariato, clear su end, unica chiave env nel sorgente).
- C8: contratto 13.6. C9: regressioni nel check.

## Esito check
delivery check f9bfc7c6-915b-42ab-bebc-dd3fe5aecb7d: ok, 8 file exit 0. Ricevuta: .git/claude-routing-work/f9bfc7c6-915b-42ab-bebc-dd3fe5aecb7d/test.json

## Mutanti sopravvissuti
Mutator non eseguito dal worker (spetta all'orchestratore).

## Limiti noti
- Impronte calcolate dopo l'esecuzione (finestra TOCTOU).
- L'insieme dei file di un glob non e ricalcolato (fase 10).
- La descrizione MCP non menziona store.
- planHash con e senza store: ora coperto da test dedicato (piano canonico e args identici in compileRecipe).

## Refactor CC e mutanti (secondo giro)
- createStore ridotto a collante con helper puri; sliceOf e runPlan spezzati (storeUnavailable, finishWithStore). Nessun cambio di comportamento.
- Test aggiunti: planHash con/senza store, store:false -> 'store non valido: solo true', piano v1 con chiave store rifiutato; soglie esatte 7/8 handle e maxBytes; createSession root; slice (offset/limit limite, default 0, data non array, isError false).
- Mutante residuo motivato: ptc-mcp-server useWorker true->false in callTool. Worker e inline producono lo stesso output per costruzione (il worker aggiunge solo isolamento e deadline), quindi non osservabile senza spia sul runner; non coperto.
- Check: ricevuta C:\git\Caronte\.git\claude-routing-work\f9bfc7c6-915b-42ab-bebc-dd3fe5aecb7d\test.json, 8 file exit 0.

## C10
Nessun test esistente scansiona ptc-mcp-server.cjs vietando process.env; compileRecipe e usato solo da tests/ptc-recipe-grep-rank.test.cjs.

File di controllo: nessuno
