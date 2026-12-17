# Fase 02_poc_ptc: PoC del programmatic tool calling (opzione B)

Comandi dalla root. Specifica: docs/Caronte_Programmatic_Tool_Calling.md, sezione 3 (dettagli opzione B) e sezioni 1-2 (formato e limiti). Il PoC e' un runner opzionale e separato, fuori dal percorso di default di Caronte: non modifica hook, routing, policy ne' settings.

## File da produrre
- `tools/ptc-poc/ptc-runner.cjs`: runner CommonJS senza dipendenze npm. Esporta `runPtc({ transport, model, system, prompt, tools, executors, maxTurns, toolTimeoutMs })`. `transport(request)` e' iniettato (async, restituisce la risposta JSON dell'API); un trasporto reale `createFetchTransport({ apiKey })` usa `fetch` verso https://api.anthropic.com/v1/messages con header `x-api-key`, `anthropic-version: 2026-10-21`, e viene usato solo se l'utente lo chiede con `--live` e `ANTHROPIC_API_KEY` presente; la chiave non va mai stampata o scritta su file.
- Ciclo: invia la richiesta con `tools` = `{type:"code_execution_20260120",name:"code_execution"}` piu' i tool locali con `allowed_callers:["code_execution_20260120"]`; non imposta mai `strict`, `tool_choice`, `disable_parallel_tool_use`. Finche' `stop_reason === "tool_use"`: per ogni blocco `tool_use` esegue l'executor locale (anche se `caller.type === "direct"`, che va gestito comunque); raccoglie i risultati in UN solo messaggio user contenente SOLO blocchi `tool_result` (content stringa, uno per ogni tool_use pendente, `tool_use_id` corrispondente); rimanda `container.id` ricevuto, la cronologia completa e lo stesso array `tools`. Esce con il testo finale su `end_turn`; errore chiaro se si supera `maxTurns`.
- Un executor che lancia un'eccezione o supera `toolTimeoutMs` (default 270000) produce un `tool_result` di errore testuale ("Error: ..."), non interrompe il ciclo.
- Rifiuta in anticipo i modelli senza supporto: qualunque id che contenga `haiku-4-5` o `claude-haiku-4`; per gli altri non decide da solo (nota nel codice: verificare `capabilities.code_execution.supported`).
- Executor di esempio, sola lettura, sul repo: `list_docs` (elenca docs/*.md con titolo) e `read_doc` ({name}, solo file in docs/, rifiuta path traversal), con output JSON descritto nella description del tool.
- CLI: `node tools/ptc-poc/ptc-runner.cjs --dry-run` stampa la richiesta iniziale che invierebbe (senza rete); `--live` come sopra.
- `tests/ptc-poc.test.cjs` (node:test, solo trasporto simulato): (1) ciclo con due tool_use programmatici nello stesso turno -> un solo messaggio user di soli tool_result con container id e stesso array tools; (2) tool_use con caller direct gestito; (3) eccezione e timeout -> tool_result di errore, ciclo prosegue; (4) maxTurns superato -> errore; (5) richiesta iniziale senza strict/tool_choice/disable_parallel_tool_use e con allowed_callers; (6) modello Haiku 4.5 rifiutato; (7) read_doc rifiuta `../package.json`; (8) --dry-run non usa la rete.
- Aggiorna con una sezione breve "PoC" (stato, come eseguire, limiti, cosa resta: prova reale con chiave e host api.anthropic.com non raggiungibile da questa sessione) il file `docs/Caronte_Programmatic_Tool_Calling.md`, senza alterare il resto.
- `.icm/mxc-ptc/02_poc_ptc/output/mxc-ptc-001/handoff.md` (3-5 righe).

## Regole
Nessuna chiamata di rete nei test. Nessun segreto. Solo i test mirati del piano: `node --test tests/ptc-poc.test.cjs`.
