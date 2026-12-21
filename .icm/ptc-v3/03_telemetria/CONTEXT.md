# 03_telemetria - Telemetria locale per tentativo (P0.5)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 3 (P0.5), sezione 8 (T22).
- `.icm/ptc-v3/02_policy/output/ptc-v3-001/handoff.md`.
- Codice: `tools/ptc-local/ptc-local.cjs` (`writeLogs` ~611, `runPlan` ~651), `tools/ptc-local/token-usage.cjs`.

## File modificabili
Coincidono con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file.
- Nuovo: `tests/ptc-telemetry.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/token-usage.cjs`, `tools/ptc-local/ptc-mcp-server.cjs` (evento anche per le chiamate MCP), `docs/Caronte_PTC_Locale_Contratto.md` (formato dell'evento e interruttore), `tests/ptc-local.test.cjs`, `tests/ptc-local-budget.test.cjs`, `tests/ptc-local-token-usage.test.cjs` (allineamento al nuovo formato del log, senza indebolire asserzioni).
- `tests/ptc-run-policy.test.cjs` (creato in 02_policy): asserisce che `runPlan` con piano non valido non crei la logDir; con l'evento per tentativo anche su validazione fallita l'asserzione diventa "nessun `runs.jsonl`/`calls.jsonl`, un solo evento in `attempts.jsonl` con status `E_SCHEMA`/`E_REF`", senza indebolire le altre asserzioni.
- Handoff: `.icm/ptc-v3/03_telemetria/output/ptc-v3-001/handoff.md`.
- File di controllo: `.claude/routing/policy.cjs` legge `<git-dir>/claude-routing-work/ptc-local/calls.jsonl` e addebita una lettura per record; la telemetria per tentativo non deve finire in quel file (usare un file separato) o va coordinata con una modifica di controllo, vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. Un evento per tentativo con: id ricetta o `plan`, revisione, numero di chiamate, byte di input e output, completezza (cause), esito (codice), durata. Emesso anche in timeout (`E_DEADLINE`) e su validazione fallita.
2. Ramo validate-only: nessuna scrittura oltre a quelle documentate (verificabile su directory temporanea).
3. Interruttore di disattivazione (variabile d'ambiente documentata): con interruttore attivo nessun file di log.
4. Nessun dato sensibile: niente contenuti, testo dei match, percorsi assoluti, argomenti letterali dei pattern (T22: test che cerca nel log una stringa sentinella presente nei file e nel pattern e ne verifica l'assenza).

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e handoff `.icm/ptc-v3/03_telemetria/output/ptc-v3-001/handoff.md` con il formato dell'evento.

## Verifica
`node --test --test-concurrency=1 tests/ptc-telemetry.test.cjs tests/ptc-local.test.cjs tests/ptc-local-budget.test.cjs tests/ptc-rank.test.cjs tests/ptc-run-policy.test.cjs`

## Criteri di accettazione
- Un evento per tentativo, inclusi timeout e validazione fallita.
- T22 coperto; interruttore verificato.
- Log scritti solo in percorsi temporanei durante i test (override della directory di log).
