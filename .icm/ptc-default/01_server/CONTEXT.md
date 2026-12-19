# 01_server — server MCP stdio in sola lettura per la PTC locale

## Decisione dell'utente
Obiettivo finale: PTC attiva di default in Caronte. Niente Messages API, niente chiave, nessun costo separato (la PTC dell'API resta opt-in e fuori da questo run). La PTC locale oggi e solo un runner CLI (`tools/ptc-local/ptc-local.cjs`) che puo lanciare solo il coordinatore via Bash: i subagent in sola lettura (Explore, ricerca-haiku, reviewer, decisione-opus) non hanno Bash. Un server MCP li raggiunge tutti.

## Fatti verificati
- `tools/ptc-local/ptc-local.cjs` esporta `{ validatePlan, executePlan, runPlan, applyOp, canonical, hashOf, resolveGitDir, PtcError, TOOLS }` e non va modificato in questa fase. `runPlan(planText, { root, validateOnly, expect, useWorker })` e async e restituisce `{ stdout, exitCode, outputHash }`; `stdout` e il JSON canonico oppure `{"error":{code,message,step}}`; con `validateOnly` restituisce `{"valid":true}`. Il CLI usa `useWorker: true` (il piano gira in un worker_thread terminabile alla scadenza). Il runner scrive gia il log e `calls.jsonl` in `<git-dir>/claude-routing-work/ptc-local/`.
- Il comportamento (grammatica, tool, limiti, denylist, determinismo) e in `docs/Caronte_PTC_Locale_Contratto.md`; l'uso in `.claude/skills/ptc-locale/SKILL.md`.
- Claude Code avvia il server MCP con cwd = root del progetto: `root = process.cwd()`.
- Protocollo MCP stdio: un messaggio JSON-RPC 2.0 per riga (newline-delimited) su stdin/stdout; stdout solo messaggi, log su stderr. Metodi: `initialize` (risposta con `protocolVersion` uguale a quello richiesto se in {`2024-11-05`,`2025-03-26`,`2025-06-18`} altrimenti `2025-06-18`, `capabilities: {tools: {}}`, `serverInfo: {name:'ptc', version}`), notifica `notifications/initialized` (nessuna risposta), `ping` (risposta `{}`), `tools/list`, `tools/call`. Metodo ignoto con id: errore `-32601`; JSON non valido: errore `-32700` con id null.

## Da fare (TDD, ub-mode: test prima, poi codice)
1. Nuovo file `tools/ptc-local/ptc-mcp-server.cjs`, CommonJS senza dipendenze, kebab-case. Esporta `createServer({ root, run })` (puro, testabile: `handle(message) -> risposta|null`) e avvia il loop stdio solo se `require.main === module`.
2. Due tool, nomi `ptc_run` e `ptc_validate`, `inputSchema` JSON Schema con una sola proprieta `plan` (stringa JSON oppure oggetto; accetta entrambi, un oggetto viene serializzato) piu, per `ptc_run`, `expect` facoltativo (hash). La `description` di `ptc_run` dice quando usarlo (fan-out o aggregazione su almeno 5 letture, il modello non ha bisogno dei valori intermedi; non per un lookup singolo) e riassume la grammatica con un esempio breve; deve stare sotto 1500 caratteri. Annotazioni `readOnlyHint: true`.
3. `tools/call` esegue `runPlan` con `{ root, useWorker: true }` (ptc_validate con `validateOnly: true`) e risponde `{ content: [{type:'text', text: stdout}], isError: exitCode !== 0 }`. Nessun contenuto parziale, nessun percorso assoluto negli errori. Piano mancante o di tipo errato: risultato `isError: true` con `E_SCHEMA`, non errore di protocollo. Tool ignoto: errore `-32602`.
4. Limite di sicurezza: il server NON apre ne scrive nulla da solo, non legge variabili d'ambiente per decidere percorsi, non accetta una `root` dal client; riusa la sola whitelist del runner. Messaggi oltre 1 MiB per riga: scarta con errore `-32600`.
5. Test `tests/ptc-mcp-server.test.cjs` (node:test, fixture in directory temporanee, nessuna lettura di file reali, funzionano anche con root contenente symlink): handshake, `tools/list` con i due tool e schema, `ptc_run` con un piano di 6 letture su fixture (output uguale a quello del runner), `ptc_validate`, piano non valido -> `isError`, tool ignoto, JSON rotto, ping, notifica senza risposta, `expect` errato -> `E_EXPECT`; e una prova end to end che lancia il file come processo figlio con `spawn`, scrive initialize + initialized + tools/list + tools/call su stdin e legge le risposte (chiudere stdin a fine prova, nessun processo residuo).
6. Qualita (ub-mode): ogni funzione con complessita <= 9; nessuna duplicazione. Non eseguire crapper/dryer/mutator (li lancia il coordinatore).

## Fuori perimetro
Non modificare `tools/ptc-local/ptc-local.cjs`, hook, `.claude/routing`, `install.cjs`, settings. Nessun altro file.

## Esito
Handoff in `.icm/ptc-default/01_server/output/ptc-default-001/handoff.md`: file toccati, comando e esito dei test mirati, scelte non ovvie.
