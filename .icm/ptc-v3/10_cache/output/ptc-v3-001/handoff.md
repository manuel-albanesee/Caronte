# Handoff fase 10_cache (ptc-v3-001)

## Azioni e motivi
- `tools/ptc-local/cache.cjs` nuovo, puro con orologio iniettato: testabile senza tempo reale.
- `handles.cjs`: `inputsChanged` esportata e riusata da `isStale`, per condividere il confronto fra handle e cache.
- `ptc-local.cjs`: enumerazioni glob registrate, `fingerprintStrongOf`, `cacheKeyOf`, `cacheCheck`, `cacheable`, `cacheStore`, `cacheLookup`, `executeFresh`. In dubbio si ricalcola (volatile per list_dir, stat, troncamenti). Un hit segue il percorso del miss.
- `ptc-mcp-server.cjs`: `createSession` con `cache`; `CARONTE_PTC_CACHE` letta solo nel ramo main.
- Contratto: nuova 13.7, nota della 13.6 aggiornata.

## Mappa test -> criterio
- `tests/ptc-cache.test.cjs`: costanti/interruttore (C1), limiti 32/33, 8388608/8388609, 299999/300000 (C2-C4), chiave (C5), hit identico (C6), T24 (C7), T30 (C8), T28, T26, non cacheabili, misura N=200, guard di sorgente (C9/C10 parziale).
- `tests/ptc-handles.test.cjs`: `inputsChanged` coperto anche in ptc-cache.test.cjs.
- `tests/ptc-mcp-server.test.cjs`: guard a due chiavi env; sessione con cache, enabled assente, store:true.

## Esito check
Ultimo check del coordinatore: tutti i file exit 0. Ricevuta: `.git/claude-routing-work/895c41a0-29e0-4675-becf-cd76e9151698/test.json`.

## Misura N=200 file (orologio reale)
Emessa con `t.diagnostic` nel test "misura" (freddo, caldo, verifyMs, scanMs); valori dipendenti dalla macchina, letti dal log del check.

## Refactoring e qualita
- cache.cjs: createCache e collante; helper di modulo con stato `s` (newState, dropEntry, evictFor, mustEvict, verifyEntry, getEntry, putEntry, statsOf...). Server: makeStore/makeCache/makeBinding/clearAll, releaseOp/readOp, runOptions. Crapper (coordinatore): max CC 7.

## Mutanti sopravvissuti
Mutator su cache.cjs: 55/70 = 78,6% (15 sopravvissuti) al primo giro. Aggiunti test esatti: chiave sha256 del literal canonico (canonicalOf), tempi del check, confini di espulsione, validita dei byte, clear. Rilancio a carico del coordinatore.
Risultato mutator finale (coordinatore): cache.cjs 68/70 (97,1%), ptc-mcp-server.cjs 109/112 (97,3%). Sopravvissuti trattati: cache r.74 (`size > 0` -> `>= 0`) ucciso con test maxEntries=0 su cache vuota; server r.19 (`o.now || Date.now`) ucciso con test TTL su orologio iniettato; server r.133 (guard di runHandleOp) ucciso con test senza sessione, store null e handle non stringa.
Equivalenti motivati: cache r.33 `now` di default `() => 0` (vedi sotto); server r.144 `useWorker: true` -> `false`: worker e esecuzione inline producono lo stesso stdout/exitCode, la differenza e solo di isolamento e timeout, non osservabile con deepStrictEqual sull'output.
Equivalente motivato: `now` di default `() => 0` in resolveConfig; senza orologio iniettato il tempo e costante e nessun risultato osservabile dipende dal valore specifico.

## Limiti noti
- TOCTOU fra verifica ed esecuzione.
- Nessuna deduplica delle richieste concorrenti in volo.

## File di controllo
Nessuno modificato.
