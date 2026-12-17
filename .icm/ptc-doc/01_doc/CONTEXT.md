# Fase 01_doc: Programmatic tool calling e implementazione in Caronte

Comandi dalla root del progetto. Scrivi `docs/Caronte_Programmatic_Tool_Calling.md` (italiano) e `.icm/ptc-doc/01_doc/output/ptc-doc-001/handoff.md` (3 righe).

## Fonte
https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling, letta il 2026-12-17. Circa 40.000 caratteri su 69.578 letti verbatim; il resto (prezzi, retention, ZDR, alcuni limiti, benchmark) e' un riassunto di modello: nel documento marca quei punti "da verificare sulla pagina".

## Fatti dalla pagina
- Claude scrive codice che chiama i tuoi tool come funzioni Python async dentro un container di code execution (restituiscono la stringa del tool_result; asyncio.gather per il parallelismo). Riduce round trip e token perche' il codice filtra/aggrega prima che il risultato entri nel contesto.
- Requisiti: nell'array `tools` il tool `{"type":"code_execution_20260120","name":"code_execution"}`; sul tool personalizzato `allowed_callers: ["code_execution_20260120"]` (anche `code_execution_20260521`, intercambiabile). Valori: `["direct"]` (default), `["code_execution_20260120"]`, entrambi (sconsigliato). `allowed_callers` non e' un blocco di sicurezza: il client deve gestire comunque un tool_use diretto. Nessun beta header indicato; esempi con `anthropic-version: 2026-10-21`.
- Modelli supportati (tra gli altri): claude-fable-5-2, claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5, claude-opus-4-8/4-7/4-6, claude-sonnet-4-6. Haiku 4.5 accetta il tool ma NON supporta il programmatic tool calling (verifica con `capabilities.code_execution.supported` dalla Models API).
- Risposta: blocco `server_tool_use` (name `code_execution`, input.code) e blocchi `tool_use` con `caller: {"type":"code_execution_20260120","tool_id":"srvtoolu_..."}` (diretto: `{"type":"direct"}`); `container: {id, expires_at}`; `stop_reason: "tool_use"`.
- Continuazione: rimandare `container` id, cronologia completa e un messaggio user con SOLO blocchi `tool_result` (uno per ogni chiamata pendente, content stringa o text; no image/document), stesso array tools. Senza container id con chiamate pendenti l'API rifiuta.
- Limiti: `strict: true` non supportato; `tool_choice` non forza chiamate programmatiche (400 se nomina un tool senza "direct"); `disable_parallel_tool_use: true` non supportato; `$ref` circolari -> 400 "Circular $ref detected"; non richiamabili: tool da MCP connector, computer_toolset_20260801, browser_toolset_20260801.
- Timeout: la chiamata pendente scade dopo circa 4 minuti (TimeoutError nel codice, ~270s). Errori di input: `invalid_tool_input`. Errori del tool vanno restituiti come tool_result testuale.
- Container: scadono dopo 30 giorni; checkpoint dopo ~5 minuti di inattivita'; `expires_at` non e' la scadenza della chiamata. ZDR non eligibile; dati conservati fino a 30 giorni. Prezzo come code execution; i token dei risultati programmatici non contano come input/output.
- Adatto a fan-out su molti elementi, risultati grandi da filtrare, ricerca iterativa; poco adatto a flussi sequenziali, poche chiamate piccole, tool che richiedono feedback utente. Benchmark riportati: -38% token su agente con 75 tool, risparmi tipici 20-40% con 10-49 tool (da verificare). Descrivere nel tool description il formato di output (es. JSON) cosi' Claude lo deserializza.

## Fatti su Caronte (verificati)
- Caronte e' un kit di routing/hook sopra Claude Code: `.claude/hooks/*.cjs` (enforce-worker, validate-agent-brief, gateguard-rtk, coordinator-budget, record-telemetry...), `.claude/routing/` (policy.cjs, icm.cjs, delivery.cjs, fsr-index.cjs, telemetry.cjs), `fsr-mcp.cjs` (indice skill/agent via MCP), isolamento subagenti (docs/Caronte_*Isolamento*).
- Nel repo NON c'e' nessuna chiamata diretta alla Messages API (nessun `api.anthropic.com`, `@anthropic-ai`, `anthropic-version`). Le deleghe passano da Claude Code (Agent/Task) e dagli hook.
- Quindi `allowed_callers` non e' un'impostazione che Caronte possa attivare oggi: dipende dal client (Claude Code) o da un nuovo runner API scritto per Caronte.

## Contenuto richiesto del documento
1. Sintesi della funzione e requisiti (con fonte e data, punti non verbatim marcati).
2. Applicabilita' a Caronte oggi: cosa NON e' possibile (nessun client API proprio) e perche'.
3. Opzioni di implementazione, con pro/contro e impatto: (A) nessuna modifica, solo monitorare se Claude Code espone la funzione; (B) runner API opzionale e separato per task di ricerca con molti tool (es. FSR), con tool `allowed_callers`, ciclo container/tool_result, timeout 270s; (C) esporre fsr-mcp come tool diretto ma con output compatto, notando che i tool MCP connector non sono richiamabili dal codice.
4. Interazioni con le regole di Caronte: routing e ICM, GateGuard/RTK sui comandi, telemetria, isolamento (il container e' ospitato da Anthropic, ZDR non eligibile, dati 30 giorni: va valutato contro la policy di isolamento), Haiku non supportato (profili ricerca-haiku/implementazione-haiku esclusi), hook e validatori non vedono le chiamate interne al codice.
5. Piano a fasi ICM con criteri di accettazione e rischi aperti; metriche da misurare (billed input token con e senza allowed_callers).
6. Decisione consigliata e domande aperte. Nessun segreto.
