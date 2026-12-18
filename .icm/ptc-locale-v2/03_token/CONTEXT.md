# Fase 03_token: misura dei token fatturati dai transcript (TDD, ub-mode)

Comandi dalla root. Input vincolante: `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`, che misura solo byte e chiamate. La v2 deve confrontare runner e lettura diretta anche sui token fatturati.

## Cosa fare
Nuovo modulo `tools/ptc-local/token-usage.cjs` (CommonJS, solo libreria standard, sola lettura, nessun processo figlio, nessuna rete) con CLI e funzioni esportate.

Sorgente: transcript di Claude Code `~/.claude/projects/<progetto>/<sessione>.jsonl`, una riga JSON per evento. Il percorso si passa sempre esplicitamente: il modulo non cerca transcript da solo e non legge altro.

## Formula (vincolante)
1. Richieste: le righe con `type: "assistant"` e `message.id`, escluse quelle con `isSidechain: true` (i subagent hanno transcript propri). Più righe con lo stesso `message.id` (streaming, un blocco per riga) formano una sola richiesta: `usage` dall'ultima riga, blocchi `content` uniti nell'ordine di apparizione.
2. Per ogni richiesta i:
   - `in_i = input_tokens + cache_creation_input_tokens + cache_read_input_tokens` (campi mancanti = 0);
   - `out_i = output_tokens`.
3. Fatturato di una finestra (somma sulle richieste uniche):
   - `input`, `cacheCreation`, `cacheRead`, `output` grezzi;
   - `inputEquivalent = round(input + 1.25 * cacheCreation + 0.1 * cacheRead)`, pesi fissi documentati nell'intestazione del modulo; `output` resta separato.
4. Costo di un gruppo di tool: se la richiesta k contiene blocchi `tool_use`, il loro risultato entra nella richiesta successiva k+1 (ordine del file). Allora:
   - `cost_k = in_{k+1} - in_k - out_k`, cioè i token di input aggiunti dai `tool_result`, più l'eventuale testo utente intermedio;
   - il costo va al gruppo di tutti i `tool_use` di k, senza ripartizione per tool; il gruppo riporta `toolUseIds` e i nomi dei tool;
   - se k+1 non esiste, `cost` è `null`; se il delta è negativo (compattazione o cambio di contesto), `cost` resta il valore grezzo con `anomaly: true`.
5. Errori espliciti con numero di riga: riga JSON malformata (righe vuote finali ammesse) ed `assistant` con `message.id` ma senza `message.usage`. Codice di uscita 2; niente scarti silenziosi.

## Interfaccia
- Export: `parseTranscript(text)`, `requests(entries)`, `billed(reqs)`, `toolCosts(reqs)`, `summarize(text, opts)`, con `opts = { since, until, toolUse }` (ISO 8601 sui `timestamp` delle righe; `toolUse` filtra il gruppo che contiene quell'id).
- CLI: `node tools/ptc-local/token-usage.cjs <transcript.jsonl> [--since ISO] [--until ISO] [--tool-use <id>]`. Stampa su stdout JSON canonico `{billed, groups}` (chiavi ordinate, come `canonical` del runner, riusabile via require) ed esce con 0.

## Divisione del lavoro
Worker (ecc-tdd-guide, Sonnet 5.5 medium): test rossi, poi modulo. Nessun file di controllo. Il runner non si modifica in questa fase, salvo l'eventuale riuso in sola lettura di `canonical` via require.

## Test minimi (`tests/ptc-local-token-usage.test.cjs`)
Fixture sintetiche scritte dal test in una cartella temporanea, mai transcript reali:
1. Deduplicazione per `message.id` con usage dall'ultima riga.
2. `billed` su 3 richieste con valori noti, incluso `inputEquivalent`.
3. Costo di un gruppo con 2 `tool_use` nello stesso messaggio: un solo valore pari a `in_{k+1} - in_k - out_k`.
4. Ultimo gruppo senza richiesta successiva (`null`) e delta negativo (`anomaly: true`).
5. Esclusione di `isSidechain`, filtro `since`/`until`, filtro `--tool-use`.
6. Errori: riga malformata ed `assistant` senza usage, con exit 2 via CLI e numero di riga nel messaggio.
7. Il CLI stampa JSON canonico deterministico: due esecuzioni danno byte identici.

## Vincoli di qualità
- ub-mode: TDD prima; ogni funzione con CRAP<10.
- Il worker esegue solo `node --test tests/ptc-local-token-usage.test.cjs`. L'orchestratore, dopo la revisione del diff, esegue crapper e mutator su `tools/ptc-local/token-usage.cjs` con test command `node --test tests/ptc-local-token-usage.test.cjs`. Il mutator si lancia sempre con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`: le copie di lavoro collegano `tests/` con un symlink e senza queste opzioni i `require` risolvono i sorgenti originali (punteggio falso 0%). I sopravvissuti si chiudono con test o rimozione di codice morto, oppure si motivano come equivalenti nell'handoff, prima della fase.

## Handoff
`.icm/ptc-locale-v2/03_token/output/ptc-locale-v2-001/handoff.md`: formula con un esempio numerico, interfaccia CLI, limiti noti (pesi di prezzo fissi, attribuzione per gruppo), esito dei test, log azioni e motivi.

## Criterio di arresto
Test mirati verdi e handoff scritto. Non misurare ancora sessioni reali: lo fa la fase 04.
