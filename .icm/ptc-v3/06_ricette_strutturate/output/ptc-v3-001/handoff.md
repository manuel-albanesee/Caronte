# Handoff fase 06, ricette strutturate

## Azioni e motivi
- `tools/ptc-local/structured-recipes.cjs`: sette ricette (json_extract, config_compare, icm_summary, duplicate_detection, project_inventory, symbol_refs, dependency_scan) su `forEachFile`/`withCoverage`/`baseMeta`, completezza propagata.
- `tools/ptc-local/js-deps.cjs`: tokenizzatore lineare a tabella di stati (codice, commenti, stringhe, template con `${}`, regex), senza eval/Function/require dei file analizzati.
- `recipes.cjs`, `compile-recipe.cjs` (validatori in TABLE), `ptc-local.cjs` (`structuredImpl`, helper `readBytes`, `kitIcm`), `text-recipes.cjs` (export di `MAX_WORK`, `baseMeta`, `perFile`).
- Contratto: sezione 13.3. symbol_refs secondo la correzione di C8 (semantic = token identificatore nel codice, accessi a proprieta' inclusi).

## Mapping test -> ricetta (`tests/ptc-recipes-structured.test.cjs`)
- json_extract: 3 test (found/missing/invalid, pointer vuoto, E_SCHEMA e confini N/N+1).
- config_compare: 3 test. icm_summary: 2. project_inventory: 2. duplicate_detection: 3.
- symbol_refs: 3 test (commento+stringa -> textual 3 semantic 1; regex/template/divisione/proprieta'; E_SCHEMA e confini).
- dependency_scan: 3 test (a->b->a, require(name) unresolved, import('./c.js') dynamic, 'fs' external; self-loop, template, index; E_SCHEMA e confini).
- registro: 14 ricette esatte, strutturate a revisione 1.

## Copertura catalogo
14 ricette: grep_rank, file_stats, grep_count, multi_grep, file_headers, file_sections, log_summary, json_extract, config_compare, icm_summary, duplicate_detection, project_inventory, symbol_refs, dependency_scan.

## Esito check
`node .claude/routing/delivery.cjs check ab991e71-1ed4-4449-85a3-a2002435e8de`: ok, tre file di test exitCode 0. Ricevuta: `C:\git\Caronte\.git\claude-routing-work\ab991e71-1ed4-4449-85a3-a2002435e8de\test.json`. Il risultato riportava `unchanged: true`: l'orchestratore verifichi che la ricevuta sia riferita ai file correnti.

## Limiti noti
- Regex/divisione euristica (dopo `}` si assume regex); template annidati gestiti con pila di graffe.
- Risoluzione moduli senza package.json `exports`, alias o estensioni oltre `['', .js, .cjs, .mjs, /index.js]`; un relativo non risolto va in `unresolved`.
- Ai confini 1000 i test verdi asseriscono `exitCode !== E_INCOMPLETE` (output oltre 16384 byte), il lato 1001 asserisce E_INCOMPLETE con causa list_cap.

## Rifattorizzazione CRAP
`cyclesOf` (CC 12) scomposta in `tarjanState`, `visitNode`, `relaxEdge`, `closeComponent` (ognuna CC <= 5), comportamento invariato e test invariati. La rotazione dei cicli e' l'ordinamento dei membri della SCC.

## Mutation (rinforzo dopo il primo giro del mutator)

Primo giro: structured-recipes.cjs 76,6%, js-deps.cjs 68,8%. Aggiunti in `tests/ptc-recipes-structured.test.cjs` 9 test unitari di js-deps (tokenizzatore, extractDeps, findFrom a 400 token, countIdent/countTextual/resolveSpec/isRelative/isSupported) e 4 test "mutator:" per structured-recipes: pointer a 200 caratteri, BOM, null/scalari come non contenitori, array di lunghezza diversa (added/removed), ordine delle differenze, file illeggibile (directory) come invalid, ordinamento di gruppi duplicati con file creati in ordine inverso, work_cap esatto (20 x 250000 byte = MAX_WORK ok, 21 incompleto), riga [path,1,0] di symbol_refs, ordinamento numerico di cmpRow (righe 2 e 10), ordinamento dei cicli e self-loop.

Mutanti probabilmente equivalenti o non uccisi (da confermare con il rilancio del mutator):
- `tarjanState.counter` iniziale 0 vs 1: gli indici sono usati solo per confronto relativo, effetto nullo.
- `reason === undefined ? null : reason` (icm_summary): il ramo reason presente dipende dal testo prodotto da icm.cjs; il test accetta null o stringa. Non e' stato aggiunto un caso con stadio ok perche' richiede esecuzione di verify.
- Confini `list_cap` esatti 1000/1001: coperti come E_INCOMPLETE vs non E_INCOMPLETE. AGGIORNAMENTO ultimo giro: il valore e' osservabile nel messaggio (`list_cap=N`), ora asserito per 1001 (N=1) e 1003 (N=3).

### Ultimo giro (uccisi con test)
- structured-recipes: pointer 200/201 caratteri (E_SCHEMA), BOM in json_extract, config_compare con left inesistente e con JSON non valido (equal null, invalid esatto, data []), conteggio list_cap, ordine dei gruppi duplicate (per primo percorso), symbol_refs textual-only e righe ordinate.
- js-deps: template con `{` e `$` isolati (&&->||), classe regex `[a/]` (===']'), `}}` non accoppiato, token mancanti a EOF per import/export/require/import( (isP/isId/isLiteral con Boolean), `from` con stringa dentro le graffe (&&->||, riga 194), `a;import ...` e `a;export ...` (+1->-1, righe 204/212), `;` prima di `from`.

### Equivalenti motivati (js-deps)
- Righe 36, 137, 192 `<`->`<=`: a j=len `src[j]`/`tokens[j]` e' undefined; scanWhile oltre la fine produce solo `slice` clampato e `adv` oltre la fine (stesso output); regexEnd ritorna -1 comunque; findFrom con token undefined non ritorna.
- Righe 118, 123, 153 `<0`->`<=0`/`0`->`1`: indexOf e regexEnd restituiscono sempre valori >= s.i+1 (>=1), mai 0.
- Righe 204/212 `1`->`0`: findFrom parte dal token `import`/`export` stesso, che non e' ne' `;` ne' `from`: risultato identico.
- 257 counter Tarjan, 133 reason icm_summary (richiede verify reale): vedi sopra.

## Qualita'
Crapper e mutator non eseguiti dal worker (spettano all'orchestratore sui file del piano); il rilancio dopo l'ultimo giro e' da fare.

## File di controllo
Nessuno toccato.
