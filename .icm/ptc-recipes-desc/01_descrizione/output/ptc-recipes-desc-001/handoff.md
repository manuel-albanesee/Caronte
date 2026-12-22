# Handoff 01_descrizione

## Log
- Aggiunto `runDescription(recipes)` in `tools/ptc-local/ptc-mcp-server.cjs`, esportata; `RUN_DESC = runDescription(RECIPES)`.
- Rimosso il rimando al contratto; testo compresso; esempio `{"recipe":"grep_rank",...}` mantenuto.
- Nuovo `tests/ptc-run-desc.test.cjs` (6 aspetti del contratto). `ptc-mcp-schema.test.cjs` non toccato.

## Descrizione
Esegue in sola lettura letture e aggregazioni locali; restituisce solo il risultato. Per un lookup singolo usa Read o Grep. plan e una stringa JSON: ricetta {"recipe":"grep_rank","pattern":"TODO","glob":"src/**/*.ts"} oppure piano {"version":1,"steps":[...],"output":"id"}. Ricette: <id(arg,...) delle 14 ricette generati dal registro>. Diagnosi: ptc_validate.

## Misure
Stima (non eseguita dal worker, senza shell): circa 700 caratteri, byte canonici attesi circa 1350 (< 1448). Prima: 1176. Valore reale da misurare dall'orchestratore.

## Test
Rosso/verde e verify non eseguiti dal worker (nessuna shell); li esegue l'orchestratore.
