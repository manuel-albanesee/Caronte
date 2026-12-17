# Programmatic tool calling e implementazione in Caronte

Fonte: https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling, letta il 2026-12-17. Circa 40.000 caratteri su 69.578 sono stati letti verbatim. Il resto (prezzi, retention, ZDR, alcuni limiti, benchmark) è un riassunto di modello: i punti relativi sono marcati **da verificare sulla pagina**.

## 1. Sintesi della funzione e requisiti

Claude scrive codice che chiama i tool dell'utente come funzioni Python async dentro un container di code execution. Ogni funzione restituisce la stringa del `tool_result`; `asyncio.gather` permette il parallelismo. Il codice può filtrare e aggregare i risultati prima che entrino nel contesto, riducendo round trip e token.

### Requisiti

| Elemento | Dettaglio |
|---|---|
| Tool di code execution | Nell'array `tools`: `{"type":"code_execution_20260120","name":"code_execution"}` |
| Tool personalizzato | `allowed_callers: ["code_execution_20260120"]` (anche `code_execution_20260521`, intercambiabile) |
| Valori di `allowed_callers` | `["direct"]` (default), `["code_execution_20260120"]`, entrambi (sconsigliato) |
| Sicurezza | `allowed_callers` non è un blocco di sicurezza: il client deve gestire comunque un `tool_use` diretto |
| Header | Nessun beta header indicato; esempi con `anthropic-version: 2026-10-21` |
| Modelli | Tra gli altri: claude-fable-5-2, claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5, claude-opus-4-8/4-7/4-6, claude-sonnet-4-6 |
| Haiku 4.5 | Accetta il tool ma NON supporta il programmatic tool calling; verifica con `capabilities.code_execution.supported` dalla Models API |

### Risposta e continuazione

- La risposta contiene un blocco `server_tool_use` (name `code_execution`, `input.code`) e blocchi `tool_use` con `caller: {"type":"code_execution_20260120","tool_id":"srvtoolu_..."}` (chiamata diretta: `{"type":"direct"}`), più `container: {id, expires_at}` e `stop_reason: "tool_use"`.
- Per continuare si rimandano: `container` id, cronologia completa e un messaggio user con SOLO blocchi `tool_result` (uno per ogni chiamata pendente, content stringa o text; niente image/document), con lo stesso array `tools`. Senza container id e con chiamate pendenti l'API rifiuta la richiesta.

### Limiti

- `strict: true` non supportato.
- `tool_choice` non forza chiamate programmatiche (400 se nomina un tool senza "direct").
- `disable_parallel_tool_use: true` non supportato.
- `$ref` circolari: 400 "Circular $ref detected".
- Non richiamabili dal codice: tool da MCP connector, `computer_toolset_20260801`, `browser_toolset_20260801`.
- Timeout: la chiamata pendente scade dopo circa 4 minuti (TimeoutError nel codice, circa 270 s). Errori di input: `invalid_tool_input`. Gli errori del tool vanno restituiti come `tool_result` testuale.
- Container: scadono dopo 30 giorni; checkpoint dopo circa 5 minuti di inattività; `expires_at` non è la scadenza della chiamata (da verificare sulla pagina).
- ZDR non eligibile; dati conservati fino a 30 giorni (da verificare sulla pagina).
- Prezzo come code execution; i token dei risultati programmatici non contano come input/output (da verificare sulla pagina).

### Quando conviene

Adatto a fan-out su molti elementi, risultati grandi da filtrare, ricerca iterativa. Poco adatto a flussi sequenziali, poche chiamate piccole, tool che richiedono feedback utente. Benchmark riportati: -38% token su un agente con 75 tool, risparmi tipici 20-40% con 10-49 tool (da verificare sulla pagina). Conviene descrivere nel tool description il formato di output (es. JSON) perché Claude lo deserializzi.

## 2. Applicabilità a Caronte oggi

Caronte è un kit di routing e hook sopra Claude Code:

- `.claude/hooks/*.cjs` (enforce-worker, validate-agent-brief, gateguard-rtk, coordinator-budget, record-telemetry, ...);
- `.claude/routing/` (policy.cjs, icm.cjs, delivery.cjs, fsr-index.cjs, telemetry.cjs);
- `fsr-mcp.cjs`, indice di skill e agent esposto via MCP;
- isolamento dei subagenti (vedi `docs/Caronte_Analisi_Funzionale_Isolamento_Subagenti.md` e `docs/Caronte_Piano_Implementazione_Isolamento_Subagenti.md`).

Nel repository **non esiste alcuna chiamata diretta alla Messages API** (nessun `api.anthropic.com`, `@anthropic-ai`, `anthropic-version`). Le deleghe passano da Claude Code (Agent/Task) e dagli hook.

Conseguenza: **oggi la funzione non è attivabile da Caronte**. `allowed_callers` è un parametro della richiesta API, quindi dipende dal client: Claude Code, oppure un nuovo runner API scritto per Caronte. Senza uno dei due non c'è nulla da configurare.

## 3. Opzioni di implementazione

| Opzione | Descrizione | Pro | Contro | Impatto |
|---|---|---|---|---|
| A | Nessuna modifica; monitorare se Claude Code espone la funzione | Costo zero, nessun rischio per policy e isolamento | Nessun beneficio finché non arriva upstream | Nessuno |
| B | Runner API opzionale e separato per task di ricerca con molti tool (es. FSR) | Riduzione di round trip e token su fan-out; controllo completo del ciclo | Nuovo codice e nuova superficie (chiave API, rete); sta fuori da hook e validatori; ZDR non eligibile | Alto: nuovo componente, nuove regole |
| C | Esporre `fsr-mcp` come tool diretto con output compatto | Beneficio parziale senza runner (meno token per risposta) | I tool MCP connector non sono richiamabili dal codice, quindi non è programmatic tool calling vero | Basso |

### Dettagli opzione B

- Tool `code_execution_20260120` più tool FSR/ricerca con `allowed_callers: ["code_execution_20260120"]`; non impostare `strict`, `tool_choice` forzato né `disable_parallel_tool_use`.
- Ciclo: richiesta, lettura di `stop_reason: "tool_use"`, esecuzione locale di ogni `tool_use` con `caller` di tipo code_execution, risposta con un solo messaggio user di soli `tool_result` e `container` id, ripetizione fino a risposta finale.
- Gestire comunque `tool_use` con `caller: direct`.
- Timeout di 270 s per la chiamata pendente: il runner deve rispondere entro tale soglia o restituire un `tool_result` di errore testuale.
- Descrivere il formato di output dei tool (JSON) nel tool description.
- Selezionare solo modelli che riportano `capabilities.code_execution.supported`.

### Dettagli opzione C

`fsr-mcp.cjs` restituirebbe risultati più compatti (campi essenziali, limite di righe). Resta un tool chiamato direttamente da Claude Code: la riduzione di token è reale ma non deriva dal codice di orchestrazione dentro il container.

## 4. Interazioni con le regole di Caronte

| Area | Interazione |
|---|---|
| Routing e ICM | Un runner B è una nuova classe di esecuzione: servirebbe una fase ICM dedicata, brief con sezioni obbligatorie e classe ROUTING definita. Non può aggirare il validatore avviando processi alternativi. |
| GateGuard/RTK | I comandi Bash/PowerShell passano da RTK. Le chiamate interne al codice nel container non sono comandi locali, ma i tool eseguiti dal runner lo sono e devono rispettare le stesse regole. |
| Telemetria | `record-telemetry` vede le deleghe di Claude Code, non il runner: servirebbe telemetria propria. Le chiamate interne al codice non sono visibili. |
| Hook e validatori | Non vedono le chiamate interne al codice di code execution: enforce-worker e coordinator-budget non possono misurarle. |
| Isolamento | Il container è ospitato da Anthropic; ZDR non eligibile, dati conservati fino a 30 giorni (da verificare sulla pagina). Va valutato contro la policy di isolamento dei subagenti. |
| Modelli | Haiku 4.5 non supporta la funzione: i profili `ricerca-haiku` e `implementazione-haiku` sono esclusi dal percorso programmatico. |

## 5. Piano a fasi ICM

| Fase | Contenuto | Criterio di accettazione |
|---|---|---|
| 01 Verifica | Rileggere per intero la pagina e confermare i punti "da verificare"; controllare se Claude Code espone la funzione | Elenco punti confermati o corretti con data |
| 02 Decisione | Valutare ZDR/retention contro la policy di isolamento | Decisione scritta di consentire o escludere il percorso |
| 03 Prototipo runner | Runner minimo fuori dal percorso di default, con un tool FSR e ciclo container/tool_result | Task di ricerca completato; gestione di timeout 270 s e `tool_use` diretto verificata |
| 04 Misura | Confronto a parità di task con e senza `allowed_callers` | Dati di billed input token raccolti su campione concordato |
| 05 Integrazione | Solo se la misura è favorevole: classe ROUTING, hook di telemetria, documentazione | Revisione del diff, test mirati con ricevuta valida |

### Metriche

- Billed input token e output token con e senza `allowed_callers`, stesso task e stesso modello.
- Numero di round trip, latenza totale, tasso di errori `invalid_tool_input` e timeout.
- Qualità del risultato finale (confronto con riferimento).

### Rischi aperti

- Punti non verbatim della pagina (prezzi, retention, ZDR, benchmark) possono differire.
- Dati fuori dal perimetro locale e conservazione fino a 30 giorni.
- Perdita di visibilità per hook, validatori e budget.
- Gestione della chiave API e della rete nel runner.
- Benchmark riportati potrebbero non applicarsi a Caronte, che usa pochi tool per sessione.

## 6. Decisione consigliata e domande aperte

**Consigliato:** opzione A ora (nessuna modifica e monitoraggio di Claude Code). Opzione B solo come pilota opzionale e separato, dopo le fasi 01 e 02 e se la policy di isolamento lo consente. L'opzione C è un miglioramento autonomo a basso costo, da non presentare come programmatic tool calling.

Domande aperte:

1. La policy di isolamento ammette un container ospitato da Anthropic con retention fino a 30 giorni e senza ZDR?
2. Esiste un caso d'uso reale con molti tool o risultati grandi (es. FSR) che giustifichi un runner?
3. Claude Code prevede di esporre `allowed_callers`? Se sì, con quale calendario?
4. Chi gestisce la chiave API e dove vive il runner (fuori dal repository o dentro `.claude/routing/`)?
5. Quali punti marcati "da verificare sulla pagina" sono determinanti per la decisione?

## 7. PoC

**Stato.** Runner opzionale dell'opzione B in `tools/ptc-poc/ptc-runner.cjs` (CommonJS, senza dipendenze), con test in `tests/ptc-poc.test.cjs` che usano solo un trasporto simulato. Non tocca hook, routing, policy o settings ed è fuori dal percorso di default.

**Come eseguire.**
- Test: `node --test tests/ptc-poc.test.cjs`.
- Richiesta iniziale senza rete: `node tools/ptc-poc/ptc-runner.cjs --dry-run`.
- Prova reale: `ANTHROPIC_API_KEY=... node tools/ptc-poc/ptc-runner.cjs --live` (la chiave non viene stampata né scritta).

**Limiti.** Executor di esempio solo `list_docs` e `read_doc` (sola lettura su `docs/`). Rifiuta in anticipo Haiku 4.5; per gli altri modelli non decide (verificare `capabilities.code_execution.supported`). Nessuna telemetria propria. Gli errori e i timeout (270 s) dei tool diventano `tool_result` testuali.

**Cosa resta.** La prova reale con chiave API: da questa sessione `api.anthropic.com` non è raggiungibile e manca la chiave, quindi il formato è verificato solo contro un trasporto simulato. Restano inoltre le fasi 01, 02 e 04 del piano (verifica della pagina, decisione ZDR, misura dei token).
