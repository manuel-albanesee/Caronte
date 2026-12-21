# 14_distribuzione - Installazione, aggiornamento e documentazione (sezione 10)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 8 (T19, T20), sezione 10 (PR 01-07, sequenza di rilascio, checklist).
- `.icm/ptc-v3/13_bench/output/ptc-v3-001/handoff.md`.
- Codice: `install.cjs` (r.17 `ptcLocalPrefix='tools/ptc-local/'`, r.115 `walk('tools/ptc-local')`), `previous-files.json` (gruppi `v26Hashes`, `ptcDefaultHashes`), `tests/routing.test.cjs` (~376, ~465: lettura dei gruppi), `tests/ptc-mcp-install.test.cjs:145` (chiavi esatte di `ptcDefaultHashes`).

## File modificabili
- Nuovi: `tests/ptc-v3-install.test.cjs`, `tests/ptc-v3-doc.test.cjs`, `docs/Caronte_PTC_Ricette.md`.
- Nuovo se assente: `CHANGELOG.md` alla root (changelog e note di compatibilita).
- Esistenti: `install.cjs` (distribuzione dei nuovi moduli ed esclusione di fixture e report), `previous-files.json` (nuovo gruppo, ad esempio `ptcV3Hashes`, con gli hash a HEAD c6d3983 dei file distribuiti modificati dal run; `ptcDefaultHashes` invariato), `GUIDA.md`, `README.md`, `README.it.md`, `docs/Caronte_PTC_Locale_Contratto.md`, `tests/ptc-mcp-install.test.cjs`, `tests/ptc-local-install.test.cjs`, `tests/routing.test.cjs` (questi tre solo per aggiungere casi sui nuovi file o sul nuovo gruppo, senza modificare le asserzioni sui gruppi esistenti).
- Handoff: `.icm/ptc-v3/14_distribuzione/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. Se l'installer deve distribuire matcher o nomi di tool MCP diversi nei settings, la modifica a `.claude/settings.routing.example.json` e descritta in `.icm/ptc-v3/CONTROL_FILES.md` e la esegue il coordinatore.

## Processo
1. Verificare come `install.cjs` legge i gruppi di `previous-files.json` prima di aggiungerne uno; aggiungere il nuovo gruppo senza toccare i precedenti.
2. Test di installazione pulita e di secondo aggiornamento su copia temporanea: nuovi moduli presenti, nessuna fixture o report distribuito, nessun duplicato, server MCP estranei preservati.
3. T19: `CARONTE_PTC_MCP=off` coerente in aggiornamento. T20: matrice dei ruoli che include ricette, handle e cache.
4. `docs/Caronte_PTC_Ricette.md`: catalogo, esempi validati, limiti, interruttori (telemetria, handle, cache), procedura di ripristino. `tests/ptc-v3-doc.test.cjs` esegue gli esempi del documento con il runner e verifica che ogni ricetta del registro sia documentata.
5. Changelog e note di compatibilita (piani v1 invariati, nuovo exit code `E_INCOMPLETE`).

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/14_distribuzione/output/ptc-v3-001/handoff.md` con l'elenco dei file distribuiti nuovi e modificati.

## Verifica
`node --test --test-concurrency=1 tests/ptc-v3-install.test.cjs tests/ptc-v3-doc.test.cjs tests/ptc-mcp-install.test.cjs tests/ptc-local-install.test.cjs tests/routing.test.cjs`

## Criteri di accettazione
- T19 e T20 coperti; installazione e aggiornamento verificati su directory temporanee.
- `tests/ptc-mcp-install.test.cjs` e `tests/routing.test.cjs` verdi senza modifiche alle asserzioni sui gruppi esistenti.
- Esempi della documentazione eseguiti dal test.
