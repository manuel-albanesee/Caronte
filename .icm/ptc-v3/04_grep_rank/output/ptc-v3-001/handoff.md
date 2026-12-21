# Handoff fase 04_grep_rank (ricetta grep_rank)

## Azioni e motivi
- `tools/ptc-local/coverage.cjs`: aggiunto ed esportato `causesExcept(cov, ignored)` per ignorare `text_truncated` nella ricetta.
- `tools/ptc-local/recipes.cjs` (nuovo): registro congelato con `grep_rank` (revision 1).
- `tools/ptc-local/compile-recipe.cjs` (nuovo): validazione (E_SCHEMA) ed espansione nel piano v1 di riferimento.
- `tools/ptc-local/grep-reduce.cjs` (nuovo): conteggio righe per file durante la scansione; helper iniettati da ptc-local per evitare dipendenze circolari.
- `tools/ptc-local/ptc-local.cjs`: `checkRequest`, `executeRecipe`, `runCore`; ricetta anche nel worker; piani v1 invariati.
- `tools/ptc-local/ptc-mcp-server.cjs`: descrizioni ridotte, `plan` = ricetta o piano come testo JSON; `expect` e `required` invariati.
- `docs/Caronte_PTC_Locale_Contratto.md`: sezione 13.1.
- Test: `tests/ptc-recipe-grep-rank.test.cjs` (T04 involucro, T05 E_SCHEMA e limit, T06 nessun I/O, T07 zero e termine ripetuto, T08 ordine, T09 parita v1 a 999/1000 e conteggio esatto a 1001/1843, T10 dimensioni/binario/vuoto, T11 termine oltre il carattere 500, expect, validate-only, worker, telemetria); `tests/ptc-mcp-schema.test.cjs` (byte tools/list < 1448).
- Revision: 1 per la ricetta, 3 per i piani v1.

## Verifica
- `node .claude/routing/delivery.cjs check 5fa10fee-885d-4178-af3d-b7ae53725214`: ok, 5 file exit 0. Ricevuta: `.git/claude-routing-work/5fa10fee-885d-4178-af3d-b7ae53725214/test.json`.
- Byte tools/list prima: 1448; dopo: non misurati esattamente, il test asserisce < 1448.

## Mutanti sopravvissuti
- Uccisi con test: compile-recipe:8 (`length > 0`, `<= MAX_TEXT`) e :39 (richieste null, array, numero), test "T05 pattern e glob di un carattere...".
- grep-reduce:36 tie-break per percorso: equivalente. `walkFiles` ordina i file con `cmpStr` e la Map conserva l'ordine di inserimento, il sort e stabile: a parita di conteggio l'ordine di visita coincide gia con quello per percorso.
- grep-reduce:27 `excluded += 1`: non raggiungibile in modo deterministico. `matchFiles` filtra gia con `isRegularInside` (symlink fuori root esclusi dalla visita), quindi `trySecure` fallisce solo per una gara tra visita e lettura; non testabile senza intervenire sul filesystem durante la scansione.
- grep-reduce:12 e :14 (`, 0` -> `, 1`): equivalenti, con file_too_large o binary la ricetta termina con E_INCOMPLETE e scarta i conteggi. Aggiunto il test "T10 binario insieme a file validi".

## Aperti per l'orchestratore
- Suite completa, crapper (complessita <= 9 per funzione nuova o modificata) e mutator sui file del piano.
- Nessun file di controllo (.claude/routing, hook, settings) toccato.
