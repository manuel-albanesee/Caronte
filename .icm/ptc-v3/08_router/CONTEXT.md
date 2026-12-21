# 08_router - Router di strategia in osservazione (P2.2)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 5 (P2.2: regole, margine 0,75, tariffe, osservazione).
- `.icm/ptc-v3/07_fsr/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/router.cjs`, `tests/ptc-router.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-local.cjs` e `tools/ptc-local/ptc-mcp-server.cjs` (solo per registrare suggerimento e scelta reale nella telemetria di 03), `docs/Caronte_PTC_Locale_Contratto.md` (sezione del router in osservazione).
- Handoff: `.icm/ptc-v3/08_router/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. Se il router richiede un nuovo tool MCP o un nome diverso, le modifiche ai file di controllo sono descritte in `.icm/ptc-v3/CONTROL_FILES.md` e le esegue il coordinatore.

## Processo
1. Funzione pura `route(input, config)` con le regole del piano, in ordine: profilo escluso o isolamento strict -> indisponibile; richiesta esplicita dell'utente rispettata; L0 per tool singolo o stima mancante; L1 se costo previsto < margine x costo L0, con margine configurabile (0, 0.10, 0.25, 0.40) e default 0.75; L2 solo su richiesta esplicita.
2. Costo da tariffe per milione di token (input, output, cache) e probabilita di retry; tariffa sconosciuta -> nessun valore monetario e nessuna promozione.
3. Modalita osservazione: registra suggerimento e scelta reale separati; non esegue entrambe le strategie, non cambia il comportamento del coordinatore.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/08_router/output/ptc-v3-001/handoff.md`.

## Verifica
`node --test --test-concurrency=1 tests/ptc-router.test.cjs`

## Criteri di accettazione
- Ogni regola ha un test, inclusi i quattro margini e il default 0.75, i confini (uguale al margine non promuove) e la tariffa sconosciuta.
- Nessuna promozione automatica: il router non modifica la strategia eseguita.
