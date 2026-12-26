# 02_server - server MCP limitato alle ricette con vantaggio misurato

Run: `.icm/ptc-solo-conveniente/run.json` (ptc-solo-conveniente-001), base Git `a5e3d1c`.
Precondizione: check di 01_routing con ricevuta valida. Fonte: `input/decisione.md` (D3, D4, D6).

## Obiettivo
`ptc_run` e `ptc_validate` via MCP accettano solo icm_summary, file_stats, multi_grep.

## Scelte confermate
- D3 `tools/ptc-local/ptc-mcp-server.cjs`: `const MCP_RECIPES = Object.freeze(['icm_summary','file_stats','multi_grep'])`, esportato.
- Ordine dei controlli (run e validate): plan non stringa o vuoto -> `E_SCHEMA`; JSON rotto ->
  `runPlan` (che da' `E_SCHEMA`); op handle in ptc_run -> come oggi; oggetto con ricetta in
  `MCP_RECIPES` -> esegue (anche `store:true`); tutto il resto (altre ricette, piani liberi,
  array, scalari) -> `E_SCOPE` con testo esatto:
  `operazione non ammessa via MCP: solo le ricette icm_summary, file_stats, multi_grep (vantaggio misurato); per il resto usa Read, Grep o Glob`
- CLI `ptc-local.cjs` e `runPlan` invariati: piani liberi e altre ricette restano nel CLI.
- D4 preambolo esatto di `RUN_DESC`:
  `Aggrega file locali in sola lettura, una chiamata, solo il risultato. Solo per: stato run ICM (icm_summary), byte e righe di piu file (file_stats), piu regex su piu file (multi_grep); altre ricette e piani liberi sono rifiutati (E_SCOPE). Per un lookup singolo usa Read o Grep. plan e una stringa JSON: {"recipe":"multi_grep","patterns":["TODO","FIXME"],"glob":"src/**/*.ts"}.`
  seguito da `Ricette:` (solo le 3 ammesse) e `Diagnosi: ptc_validate.`; `runDescription`
  mantiene la firma.
- `VALIDATE_DESC` esatto:
  `Valida senza eseguire una ricetta ammessa da ptc_run (icm_summary, file_stats, multi_grep): {"valid":true} oppure un errore. Solo per debug.`

## Chi scrive cosa
Worker implementazione-sonnet (TDD): server e test. Orchestratore: diff, `review.json`,
`quality.json` (crapper e mutator su `ptc-mcp-server.cjs`, test mirati come test command,
`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`), handoff con `Dryer:` e check.

## File esatti
`tools/ptc-local/ptc-mcp-server.cjs`, `tests/ptc-mcp-server.test.cjs`, `tests/ptc-run-desc.test.cjs`,
`tests/ptc-mcp-schema.test.cjs`, `tests/ptc-adoption.test.cjs` (sono anche i test mirati).

## Criteri di accettazione
- c1 ptc-mcp-server: RECIPE passa da grep_rank a multi_grep; ogni chiamata ammessa da' lo stesso
  risultato di `runPlan` sullo stesso piano.
- c2 Ogni ricetta del catalogo fuori da `MCP_RECIPES` e ogni piano libero danno `E_SCOPE` sia con
  run sia con validate, con il testo esatto; JSON rotto da' `E_SCHEMA`; plan vuoto `E_SCHEMA`.
- c3 ptc-run-desc: le 3 ricette ammesse presenti, le altre assenti; nessun `"version":1`;
  `E_SCOPE` presente; l'esempio del preambolo passa il `ptc_validate` del server.
- c4 ptc-mcp-schema: multi_grep sostituisce grep_rank; `BYTES_BEFORE` abbassato al nuovo valore
  misurato con un piccolo margine (riportare misura e margine nell'handoff).
- c5 ptc-adoption (b): `file_headers(` assente dalla descrizione.
- c6 Handle e `store:true` funzionano per le ricette ammesse come prima.
- c7 Test mirati verdi; CRAP<10; mutanti sopravvissuti uccisi o motivati come equivalenti.

## Casi limite
Ricetta ammessa con campi non validi: errore di schema della ricetta, non `E_SCOPE`.
`{"recipe":"MULTI_GREP"}` o con spazi: `E_SCOPE`. Nessun test saltato o indebolito; un'asserzione
rimossa va sostituita da una equivalente sulla nuova regola.

## Criterio di arresto
Stop quando c1-c7 sono veri e il verify passa. Non toccare CLI, `runPlan`, routing o documenti.
