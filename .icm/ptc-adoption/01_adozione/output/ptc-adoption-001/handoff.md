# Handoff ptc-adoption-001 (Keep a Log)

REVIEW_ID e6b4c380-5b1f-4d8b-9eaa-094fc5e2a5a6, fase 01_adozione. Nessun test eseguito dal worker (nessuna shell): tutto da verificare dall'orchestratore.

## Changed
- (a) `ptc-mcp-server.cjs`: `_meta {"anthropic/alwaysLoad": true}` solo su `ptc_run`.
- (b) `recipes.cjs`: campo `use` (max 60 car.) per ogni ricetta; `runDescription` emette `id(args): use` una per riga, incipit "usala subito", esempio unico e "Per un lookup singolo usa Read o Grep" mantenuti. Lunghezza stimata circa 1400-1450 caratteri (< 1500), da misurare.
- (c) `multi_grep` `output: counts|text` (`compile-recipe.cjs`, `text-recipes.cjs`); counts invariato, text con `cutLines`, testo max 300.
- (d) `ptc-local.cjs`: tetto 32768 per le ricette (piani liberi 16384), messaggio con `Rimedio:`.
- (e) `structured-recipes.cjs`: `icm_summary` accetta id, cartella o `.json`, sempre via `trySecure`.
- (f) `cacheKeyOf` include `recipe.args`: pattern diversi con lo stesso glob non condividono piu la voce di cache.
- Test: nuovo `tests/ptc-adoption.test.cjs`; `ptc-mcp-schema.test.cjs` `BYTES_BEFORE` 1448 -> 2400 (stima, serve per le righe `use` per ricetta; il costo e minore di un turno ToolSearch da circa 35k token); `ptc-run-desc.test.cjs` base `multi_grep` e tetto 2400. L'orchestratore misuri i byte reali di `canonical({tools})` e stringa il tetto.
- Docs: `Caronte_PTC_Ricette.md`, `Caronte_PTC_Locale_Contratto.md`.

## Log di azioni e motivi
- `use` in una tabella `USE` per non toccare ogni chiamata `recipe()`.
- `output` normalizzato a `counts` in `args` per chiave cache stabile.
- Valori misurati dall'orchestratore: 2122 byte per `canonical({tools})` (tetto test 2200) e 1385 caratteri per la descrizione.
- Mutante equivalente: `clipLine` `<=` -> `<` (a 300 caratteri lo slice restituisce la stessa riga).
- Test aggiunto per i confini di `clipLine` (300, 301, surrogati a indice 299 e 298).
- Rischi (stime iniziali): byte reali e lunghezza descrizione stimati; il test (d) assume nessun tetto di righe per file in `multi_grep` text.
