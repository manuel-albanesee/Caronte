# Handoff 03_token

## Formula
Richieste = righe `assistant` con `message.id`, non sidechain; stesso id = una richiesta (usage dall'ultima riga, `tool_use` uniti in ordine).
`in = input + cacheCreation + cacheRead`; `out = output_tokens`.
`cost_k = in_{k+1} - in_k - out_k` per il gruppo di tutti i `tool_use` di k; `null` se manca k+1; negativo grezzo con `anomaly:true`.
`inputEquivalent = round(input + 1.25*cacheCreation + 0.1*cacheRead)`.

Esempio: k: input 10, cacheRead 90, out 20 (in=100); k+1: input 10, cacheRead 190 (in=200). cost = 200-100-20 = 80.

## Interfaccia
`node tools/ptc-local/token-usage.cjs <transcript.jsonl> [--since ISO] [--until ISO] [--tool-use <id>]` -> JSON canonico `{billed, groups}` (canonical riusato da ptc-local.cjs via require). Errori su stderr, exit 2 (riga malformata, assistant senza usage con numero di riga, argomenti o file non validi).
Export: parseTranscript, requests, billed, toolCosts, summarize, parseArgs.

## Limiti noti
- Pesi di prezzo fissi; costo attribuito al gruppo, non al singolo tool.
- La finestra since/until usa il `timestamp` della riga: `billed` filtra le richieste, `groups` filtra per timestamp della richiesta k (il costo usa comunque k+1 anche fuori finestra). Righe senza timestamp sono escluse se la finestra e' attiva. `--tool-use` filtra solo `groups`, non `billed`.
- `parseTranscript` restituisce `{line, data}` per conservare il numero di riga.

## Test
`node --test tests/ptc-local-token-usage.test.cjs`: 13 pass, 0 fail (6 test aggiunti per i sopravvissuti del mutator, 83,1%). Crapper e mutator non eseguiti (spettano all'orchestratore).

## Log azioni e motivi
- Test rossi prima (modulo assente), poi implementazione minima.
- Funzioni piccole per tenere CRAP<10; Map per ordine di prima apparizione.

## Sopravvissuti del mutator
Tutti e 11 chiusi con test (righe 11, 25, 46, 63, 70, 72, 73, 92); nessuna mutazione equivalente dichiarata, nessun codice rimosso. Rimutazione da rieseguire a cura dell orchestratore.

## Orchestratore
- Diff letto: token-usage.cjs (formula del contratto, nessun child_process, riusa canonical del runner) e test su fixture sintetiche.
- crapper: massimo 7,1 (inWindow).
- Mutator (NODE_OPTIONS=--preserve-symlinks --preserve-symlinks-main, --mutate-all): primo giro 54/65 (83,1%); dopo i 6 test aggiunti 65/65 (100%).
- Limite noto: il costo di un gruppo di tool_use include anche testo e reminder di sistema iniettati tra le due richieste; lo si legge come limite superiore del costo del risultato.
