# Fase 01_descrizione: descrizione di ptc_run generata dal registro delle ricette

Run: `.icm/ptc-recipes-desc/run.json` (runId `ptc-recipes-desc-001`).
Profilo: ecc-tdd-guide, classe `sviluppo`, metodo ub-mode (prima il test rosso, poi il codice).

## Perché

Nella misura v3 reale (`.icm/ptc-bench-v3-live/03_misura/output/ptc-bench-v3-live-001/misura.md`) C costa il 15.5% più di A. Nei transcript si vede la causa probabile: `RUN_DESC` in `tools/ptc-local/ptc-mcp-server.cjs` cita solo `grep_rank` e rimanda a `docs/Caronte_PTC_Locale_Contratto.md`, che non viene installato. Il modello non conosce le altre 13 ricette e ne inventa, per esempio `json_fields`.

## Input (sola lettura salvo i file modificabili)

- `tools/ptc-local/ptc-mcp-server.cjs`: `RUN_DESC` (righe 47-50) e `TOOLS`.
- `tools/ptc-local/recipes.cjs`: il registro `RECIPES`, dove ogni voce ha `id`, `args` e `description`.
- `tools/ptc-local/ptc-local.cjs`: `canonical` e `runPlan`, con `validateOnly`.
- `tests/ptc-mcp-schema.test.cjs`: `BYTES_BEFORE = 1448` sui byte di `canonical({tools: TOOLS})`, più i match `/grep_rank/` e `/ptc_validate/`.
- `tests/ptc-mcp-server.test.cjs`: ogni descrizione deve restare sotto i 1500 caratteri.
- `tests/ptc-run-policy.test.cjs`: nessuna soglia numerica di letture nel file del server, secondo la regex `THRESHOLD`.

Misura di partenza: oggi `canonical({tools: TOOLS})` occupa 1176 byte. La lista `id(arg,...)` delle 14 ricette, separate da spazio, occupa 378 caratteri. Restano 272 byte di margine sotto 1448, quindi il resto del testo va compresso. Ogni `"` dentro la descrizione costa 2 byte nel JSON canonico.

## File modificabili (CAPABILITY: write)

- `tools/ptc-local/ptc-mcp-server.cjs`, solo per costruire la descrizione di `ptc_run` ed esportare la funzione che la produce.
- `tests/ptc-run-desc.test.cjs`, nuovo.
- `tests/ptc-mcp-schema.test.cjs`, solo se restare sotto 1448 byte è davvero impossibile. In quel caso si alza `BYTES_BEFORE` al minimo necessario, con un commento e una motivazione nell'handoff che riporta i byte ottenuti dopo la compressione.
- `.icm/ptc-recipes-desc/01_descrizione/output/ptc-recipes-desc-001/handoff.md`

Non si toccano `recipes.cjs`, la documentazione, l'installer né il runner del benchmark.

## Requisiti

1. Esportare da `ptc-mcp-server.cjs` una funzione pura `runDescription(recipes)`, con `TOOLS[0].description === runDescription(RECIPES)`, dove `RECIPES` è importato da `./recipes.cjs` con `path.join(__dirname, ...)` come le altre dipendenze.
2. La descrizione:
   - elenca ogni ricetta del registro come `id(arg,arg,...)`, con gli argomenti in ordine di registro, generati da `Object.values(recipes)` e non scritti a mano;
   - contiene almeno un esempio di ricetta come JSON `{"recipe":...}`, che deve superare la validazione;
   - cita ancora `ptc_validate`, la forma piano `{"version":1,"steps":[...],"output":"id"}` e la preferenza per Read/Grep nei lookup singoli;
   - non contiene più il rimando a `docs/Caronte_PTC_Locale_Contratto.md` né la parola `Contratto`.
3. Nessun altro cambio di comportamento:
   - niente `alwaysLoad`;
   - `VALIDATE_DESC`, lo schema, le annotazioni, l'ordine dei tool e il dispatch restano invariati.
4. Limiti: byte di `canonical({tools: TOOLS})` < 1448 e descrizione < 1500 caratteri.

## Test nuovo `tests/ptc-run-desc.test.cjs` (scritto prima, rosso, poi verde)

1. Per ogni voce di `RECIPES`, `TOOLS[0].description` contiene `` `${id}(${args.join(',')})` ``.
2. `TOOLS[0].description === runDescription(RECIPES)`.
3. Generazione, non copia: con il registro finto `{ zz_fake: { id: 'zz_fake', args: ['a', 'b'] } }` l'output contiene `zz_fake(a,b)` e non contiene `dependency_scan(`.
4. Non contiene `Caronte_PTC_Locale_Contratto` né `Contratto`.
5. L'esempio, cioè l'unico frammento che corrisponde a `/\{"recipe":[^}]*\}/`, esiste, è JSON valido e `runPlan(esempio, { root: <mkdtemp>, validateOnly: true })` esce con 0. La directory temporanea va rimossa a fine test.
6. Byte canonici < 1448, ricalcolati nel test.

I test devono funzionare con una root che contiene symlink, perché li usa il mutator: niente letture di file reali via runner PTC e fixture solo in directory temporanee.

## Comandi dalla root

- Il worker esegue soltanto `node --test tests/ptc-run-desc.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-run-policy.test.cjs`, che è anche il verify della fase.
- L'orchestratore, dopo la revisione del diff, esegue crapper e mutator sul solo `tools/ptc-local/ptc-mcp-server.cjs`, con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e `--test-command "node --test tests/ptc-run-desc.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-mcp-server.test.cjs"`. I mutanti sopravvissuti in `runDescription` vanno uccisi con un test oppure motivati come equivalenti nell'handoff.

## Handoff (`output/ptc-recipes-desc-001/handoff.md`)

L'handoff contiene:

- il log Keep a Log;
- la descrizione finale, testuale;
- i byte canonici prima e dopo (1176 e il nuovo valore) e la lunghezza della descrizione;
- la sequenza rosso/verde dei test;
- l'esito del comando di verifica.

## Criterio di arresto

La fase è chiusa quando il verify è verde, l'handoff è scritto e il check ICM ha una ricevuta valida. Se restare sotto 1448 byte richiede di togliere ricette o argomenti, il worker si ferma con `BLOCCATO` invece di alzare la soglia senza motivazione.
