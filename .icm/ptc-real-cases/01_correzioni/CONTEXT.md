# Fase 01_correzioni: glob con graffe e vincoli nella descrizione

Run: `.icm/ptc-real-cases/run.json` (runId `ptc-real-cases-001`). Profilo ecc-tdd-guide, classe `sviluppo`, metodo ub-mode (test prima). Il worker non ha shell: l'orchestratore esegue i test mirati e il verify.

## Obiettivo

1. **Graffe nei glob.** Oggi `GLOB_ESCAPE` in `tools/ptc-local/ptc-local.cjs` tratta `{` `}` come letterali, quindi `a/{x,y}.cjs` o `{tests,.claude/routing}/**/*.cjs` leggono 0 file con `complete:true` e nessun errore. Va supportata l'espansione:
   - `{a,b}` diventa un'alternativa; le graffe annidate sono ammesse (`a/{x,{y,z}}.cjs`);
   - al massimo 64 alternative espanse in totale per glob, con costante esportata (es. `MAX_BRACE_ALTERNATIVES`);
   - sono errori `E_TOOL` (exit diverso da 0, mai 0 file in silenzio): `{` non chiusa, `}` senza apertura, `{}` vuota, gruppo senza virgola (`{x}`), superamento del limite.
   - Vale per tutti gli usi di `matchFiles` (glob, grep, ricette via `h.matchFiles`). Il resto della sintassi glob resta invariato.
2. **Vincoli nella descrizione.** `runDescription` in `ptc-mcp-server.cjs` elenca solo i nomi degli argomenti; la rimisura ha avuto 11 `E_SCHEMA` (`unit` ammette solo `lines|occurrences`, `limit` 1-100). I vincoli di `optEnum`/`optInt` in `compile-recipe.cjs` diventano dati dichiarati una volta sola (per ricetta e argomento) e usati sia dal `check` sia da `runDescription`. Formato suggerito: `grep_count(pattern,glob,unit=lines|occurrences,limit=1-100)`. Il verify richiede che la descrizione di `ptc_run` contenga `lines|occurrences` e `1-100`.

## Input

Quelli del manifest. Il difetto delle graffe è riprodotto: fixture `a/x.cjs` (2 righe `k`), `a/y.cjs` (1), `a/z.cjs` (1); ricetta `grep_count` pattern `k`, glob `a/{x,y}.cjs` restituisce `data: []`, `filesScanned: 0`, exit 0.

## Uscite (solo queste)

- `tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`;
- nuovo `tests/ptc-glob-braces.test.cjs`: espansione semplice, annidata, ordine dei risultati, ogni caso di errore, limite esatto (64 ammesso, 65 errore);
- `tests/ptc-run-desc.test.cjs` aggiornato al nuovo formato (generato dal registro, vincoli presenti, coerenza con il `check`: ogni valore elencato è accettato, uno fuori è respinto);
- `tests/ptc-mcp-schema.test.cjs`: `BYTES_BEFORE` (1448) si alza solo se serve, al minimo necessario, con motivazione nell'handoff;
- `output/ptc-real-cases-001/handoff.md`.

## Regole

- Fixture in `fs.mkdtempSync` (con `cpSync` e `dereference: true` se servono copie); nessun test legge file reali del repository tramite il runner PTC: il mutator gira con radice a symlink.
- Comando mirato dell'orchestratore: `node --test tests/ptc-glob-braces.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-local.test.cjs tests/ptc-local-grammar.test.cjs tests/ptc-recipes-text.test.cjs`. Dopo la consegna l'orchestratore esegue crapper e mutator sui tre file di codice; i mutanti sopravvissuti nel codice toccato si uccidono o si motivano nell'handoff.

## Handoff

Log Keep a Log, semantica scelta per le graffe, byte della descrizione prima/dopo, eventuale nuovo `BYTES_BEFORE` con motivo.

## Criterio di arresto

Verify del manifest con exit 0 (sonda indipendente su fixture, descrizione, test mirati) e ricevuta check valida.
