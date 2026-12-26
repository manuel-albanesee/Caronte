# Handoff 02_server

Base a5e3d1c. Codice e test di implementazione-sonnet, una riga di implementazione-haiku (SCOPE_MSG ricavato da MCP_RECIPES); diff letto dall'orchestratore.

## Azioni e motivi
- `MCP_RECIPES` è l'unica fonte dell'elenco usato da controllo, messaggio e ricette descritte. Il testo del preambolo e di `ptc_validate` cita i tre nomi alla lettera, come da contratto, ed è fissato dai test.
- `callTool` legge il JSON una volta sola (`parsePlan`): operazione su handle, poi ambito, poi `runPlan`. Il JSON rotto resta `E_SCHEMA`.
- CLI e `runPlan` invariati: piani liberi e altre ricette restano lì.
- Schema sempre caricato: da circa 2,1 KB a 1398 byte; tetto nei test da 2200 a 1450 (margine 52).

## Criteri
- c1, c2, c6: tests/ptc-mcp-server. c3: tests/ptc-run-desc. c4: tests/ptc-mcp-schema. c5: tests/ptc-adoption. c7: sotto.
- Asserzioni sostituite: i vincoli delle ricette non ammesse si provano ora su `runDescription(RECIPES)`; i piani liberi via MCP provano `E_SCOPE` e la parità con `runPlan` è provata con le ricette ammesse.

## Verifiche
- `node --test` sui quattro file: tutti superati.
- Crapper: nessuna funzione toccata a 10 o più.
- Mutator sulle funzioni toccate: 22 eliminati, 0 sopravvissuti, 0 non coperti.
- Fuori contratto: quattro test di ptc-matrix, ptc-mcp-install e ptc-v3-install descrivono il comportamento precedente alla fase 01; li tratta la fase 02b, aggiunta per questo.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log d9afd0892adc
