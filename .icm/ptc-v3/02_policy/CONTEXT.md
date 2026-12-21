# 02_policy - Politica d'uso e validazione interna (P0.4)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 3 (P0.4), sezione 8 (T03, T21).
- `.icm/ptc-v3/input/analisi-integrale-estratto.md`: principi su politica e soglia.
- `.icm/ptc-v3/01_completezza/output/ptc-v3-001/handoff.md`.

## File modificabili
Coincidono con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file.
- Nuovo: `tests/ptc-run-policy.test.cjs`.
- Esistenti (occorrenze della soglia delle 5 letture): `CLAUDE.md:12`, `README.it.md:34`, `README.md` (versione inglese della stessa regola, se presente), `GUIDA.md:390` e `:433`, `.claude/skills/ptc-locale/SKILL.md:3` e `:9`, `docs/Caronte_PTC_Locale_Contratto.md:299`, `docs/Caronte_PTC_Default.md` (se riporta la soglia), `tools/ptc-local/ptc-mcp-server.cjs:13` (descrizione del tool e validazione interna di `ptc_run`), `tests/protocol-opus-rule.test.cjs:41` (oggi `assert.match(text, />= ?5 letture/)`: va sostituito da un'asserzione sulla nuova regola, non rimosso).
- `tools/ptc-local/ptc-local.cjs` per la validazione interna e la diagnostica `${p}`.
- Test esistenti da allineare alla nuova regola senza indebolirli: `tests/ptc-mcp-server.test.cjs`, `tests/ptc-mcp-policy.test.cjs`, `tests/ptc-local-skill.test.cjs`, `tests/ptc-default-doc.test.cjs`.
- Handoff: `.icm/ptc-v3/02_policy/output/ptc-v3-001/handoff.md`.
- Invariato: `docs/Caronte_PTC_Benchmark.md` (report storico).
- File di controllo: `.claude/routing/policy.cjs` contiene un messaggio sulla PTC (r.366); non va modificato da questa fase, vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. Sostituire la soglia numerica con la regola del piano: PTC quando il compito e un'aggregazione locale ripetibile coperta dal runner, percorso nativo per lookup singoli o quando PTC non e disponibile; nessun obbligo di chiamare `ptc_validate` prima di `ptc_run`.
2. `ptc_run` valida internamente il piano e restituisce lo stesso errore di `ptc_validate` senza eseguire I/O se il piano non e valido. `ptc_validate` resta per la diagnosi e non legge file del progetto (T21: verificabile con root inesistente o con spia su fs).
3. Diagnostica per la stringa letterale `${p}` in argomenti dei tool: messaggio esplicito, nessuna riscrittura automatica (T03).
4. Riuso dei piani solo per ricette verificate: nessuna cache di piani liberi.
5. Aggiornare i test documentali in modo che falliscano se la soglia ricompare (`/>= ?5 letture/` assente nei file elencati).

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e `.icm/ptc-v3/02_policy/output/ptc-v3-001/handoff.md` (file toccati, testo della nuova regola, esito dei test).

## Verifica
`node --test --test-concurrency=1 tests/ptc-run-policy.test.cjs tests/protocol-opus-rule.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-mcp-policy.test.cjs tests/ptc-local-skill.test.cjs tests/ptc-default-doc.test.cjs`

## Criteri di accettazione
- Nessuna occorrenza della soglia delle 5 letture nei file elencati, verificata da test.
- T03 e T21 coperti con titolo che inizia con l'ID.
- Le regole del protocollo in `CLAUDE.md` restano coerenti con `tests/protocol-opus-rule.test.cjs` (stessa regola, nuova formulazione).
- Documentazione senza logica: esente dai tool di qualita; la parte di codice (validazione interna, diagnostica) passa da crapper e mutator a cura dell'orchestratore.
