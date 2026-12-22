# Fase 01_runner: runner live v3 (claude -p) testato senza sessioni reali

Run: `.icm/ptc-bench-v3-live/run.json` (runId `ptc-bench-v3-live-001`).
Profilo: ecc-tdd-guide (Sonnet 5.5, effort medium), classe `sviluppo`, metodo ub-mode (TDD prima, poi qualità).

## Obiettivo

Creare il modulo nuovo `tools/ptc-bench/live-v3.cjs`, con una CLI propria, che esegue la misura reale A/C delle ricette PTC v3 con `claude -p` sugli scenari B01-B04. Il modulo verifica poi i risultati contro gli oracoli e ne ricava le righe di sintesi usate dalla fase 03. In questa fase non parte nessuna sessione reale: i test usano un binario `claude` finto e un'installazione iniettata.

## Input (sola lettura)

- `tools/ptc-bench/scenarios-v3.cjs`: da qui si importano `SCENARIOS`, `planRuns`, `mulberry32` e `shuffle`. Si usa `SCENARIOS[id].generate(seed, size)` per ottenere `{files, request, spec}` e `SCENARIOS[id].oracle(spec)` per la risposta attesa.
- `tools/ptc-bench/metrics-v3.cjs`: da qui si importano `report`, `decisionTable` e `DECISIONS`.
- `tools/ptc-bench/ptc-bench.cjs`: è solo un riferimento per lo stile di `setupProject`, `parseStream`, `checkGuard` e `modelEquivalent`. Le funzioni non esportate (`setupProject`, `installKit`, `claudeTarget`, `sessionEnv`, `runProcess`, `claudeArgs`) vanno reimplementate in `live-v3.cjs`, senza modificare `ptc-bench.cjs`. Le funzioni esportate (`parseStream`, `modelEquivalent`, `checkGuard`) si possono importare.
- `tests/ptc-bench-v3.test.cjs`: è un test esistente e deve restare verde.
- `tools/ptc-local/ptc-mcp-server.cjs`: lo schema di `ptc_run` ha `plan`, una stringa JSON, ed `expect`, facoltativo. Una ricetta ha la forma `{"recipe":"<nome>",...}` dentro `plan`.
- `install.cjs`: con `CARONTE_PTC_MCP=off` nell'ambiente il server `ptc` non viene registrato in `.mcp.json`.
- `docs/Caronte_PTC_Ricette.md`: elenca le 14 ricette. Per B01-B04 sono pertinenti `file_headers`, `grep_count`, `json_extract` e `log_summary`.
- `.icm/ptc-v3/13_bench/output/ptc-v3-001/handoff.md`: conferma che il runner live non è mai stato implementato e che Pilota e Conferma non sono mai stati eseguiti.

## File modificabili (CAPABILITY: write)

- `tools/ptc-bench/live-v3.cjs`, nuovo.
- `tests/ptc-bench-v3-live.test.cjs`, nuovo.
- `.icm/ptc-bench-v3-live/01_runner/output/ptc-bench-v3-live-001/handoff.md`.

Non vanno modificati `ptc-bench.cjs`, `scenarios-v3.cjs`, `metrics-v3.cjs`, la documentazione né altri test.

## Disegno vincolante

### Piano

- Scenari e dimensioni: B01 con size 10, B02 con size 10, B03 con size 30, B04 con size 50. Il seed di default è 20260512 e si può cambiare con `--seed`.
- Le righe si ottengono con `planRuns({scenarios:['B01','B02','B03','B04'], variants:['A','C'], states:['freddo'], reps:3, seed, sizes:{B01:10,B02:10,B03:30,B04:50}})`. Il risultato è di 24 righe: 4 scenari, 2 varianti, 3 repliche, in blocchi. L'ordine delle varianti dentro ogni blocco è quello mescolato da `planRuns`.
- Il preset `pilot` di `scenarios-v3` non va usato, perché include B e lo stato caldo.

### Progetto per riga

Per ogni riga si crea un progetto nuovo in una cartella temporanea (`fs.mkdtempSync(os.tmpdir())`), con una cartella di configurazione temporanea separata. Questa cartella vale come `CLAUDE_CONFIG_DIR` solo per l'installazione del kit (passo 3), mai per la sessione:

1. Scrivere i file dello scenario sotto `dati/<path>`.
2. Eseguire `git init -q`.
3. Installare il kit come fa `setupProject` in `ptc-bench.cjs`. Per la variante A l'ambiente di installazione contiene `CARONTE_PTC_MCP=off`; per la variante C non lo contiene.
4. Eseguire `git add -A` e `git commit`.

L'installazione è iniettabile con l'opzione `install(root, {variant, env})`, così i test possono sostituirla. Alla fine della riga si rimuove la cartella temporanea.

### Prompt

Il prompt contiene solo la richiesta e chiede come risposta un solo JSON, senza testo attorno. La forma è quella dell'oracolo, con `path` uguale al nome del file senza `dati/`:

- B01: `[{"path","first"}]`. `first` è la prima riga del file e può essere la stringa vuota.
- B02: `[{"path","righe","occorrenze"}]`. `righe` è il numero di righe che contengono `TODO`; `occorrenze` è il numero totale di `TODO`.
- B03: `[{"path","version":{"state","value"?},"status":{"state","value"?}}]`. `state` vale `assente`, `null` oppure `valore`; `value` compare solo con `valore`.
- B04: `{"total","totals","top5":[{"path","count"}]}`. Il codice è il secondo campo di ogni riga. `count` è il numero di righe del file con un codice, quindi tutte le righe. `top5` è ordinato per `count` decrescente e, a parità, per `path` crescente.

Per la variante C il prompt aggiunge che `mcp__ptc__ptc_run` è disponibile e che, quando una ricetta è adatta, va preferita al piano libero.

Il prompt è identico tra A e C, tranne questa aggiunta. È esposto come `promptFor(scenario, variant)`.

### Invocazione

`claude -p <prompt> --output-format stream-json --verbose --model claude-sonnet-5-5 --max-turns 12 --max-budget-usd 1 --strict-mcp-config --allowedTools <lista>`

- La lista di `--allowedTools` è `Read,Grep,Glob` per A. Per C è `Read,Grep,Glob,mcp__ptc__ptc_run,mcp__ptc__ptc_validate`, e la variante C aggiunge `--mcp-config .mcp.json`.
- La cwd è la root del progetto temporaneo.
- L'ambiente della sessione si costruisce con `sessionEnv(base)`, esportata, come l'omonima funzione di `ptc-bench.cjs`:
  - parte da una copia dell'ambiente di base;
  - cancella `CLAUDE_CONFIG_DIR` e `CARONTE_PTC_MCP`, perché la sessione deve usare la configurazione e l'autenticazione dell'abbonamento dell'utente;
  - imposta `CARONTE_SKILL_INDEX` e `FSR_HOME` se esiste `.caronte/.fsr` del repository.

  Il temporaneo `CLAUDE_CONFIG_DIR` e `CARONTE_PTC_MCP=off` della variante A esistono solo nell'ambiente dell'installazione.
- Il binario si può sostituire con la variabile `PTC_BENCH_CLAUDE`, che è il percorso di uno script node o di un eseguibile.
- La funzione `claudeArgs(variant, prompt)` è esportata e testata argomento per argomento.

### Guardia di init

Il primo evento `system`/`init` dello stream elenca i tool disponibili:

- In A non deve comparire alcun tool `mcp__ptc__`.
- In C deve comparire `mcp__ptc__ptc_run`.

Se la guardia fallisce, la riga resta registrata con `discard: "guardia-init"` e viene esclusa dalle metriche.

L'unico altro motivo di scarto è `processo`: il processo termina senza alcun evento `result`, per esempio per un'uscita diversa da 0. Esistono quindi solo `guardia-init` e `processo`.

Una sessione che produce l'evento `result` non è mai scartata: `discard` vale `null` e la riga entra nelle metriche.

- Se la risposta è un JSON valido ma diverso dall'oracolo, `exact` è `false`.
- Se non si estrae alcun JSON, anche quando la sessione si ferma per `max-turns` o `max-budget`, `answer` è `null` ed `exact` è `false`.

In entrambi i casi il fallimento pesa sull'accuratezza e non sparisce dalle metriche.

### Campi di ogni riga in `results.json`

- `block`, `scenario`, `size`, `variant`, `rep`, `position`, `seed`.
- `exact`: booleano, uguaglianza profonda tra risposta e oracolo indipendente dall'ordine delle chiavi degli oggetti. L'ordine degli array conta: è quello dei file per B01-B03 e quello di `top5`.
- `answer`: il JSON estratto, oppure `null`.
- `discard`: `null` oppure un motivo.
- `costUsd`: `total_cost_usd` dell'evento `result`.
- `numTurns`.
- `modelEquivalent`: calcolato come in `ptc-bench.cjs`.
- `tools`: conteggio dei `tool_use` per nome.
- `ptcRun`: `{total, recipe, freePlan, recipes:{<nome>:n}}`. Si ottiene leggendo `input.plan` di ogni `tool_use` `mcp__ptc__ptc_run` come JSON: se ha la chiave `recipe` la chiamata è una ricetta, altrimenti un piano libero. Un `plan` non parsabile conta come piano libero.
- `ptcErrors`: i codici `E_*` presenti nei `tool_result` delle chiamate PTC.
- `retries`: il numero di chiamate `ptc_run` che seguono un errore `E_*`.
- `permissionDenials`: la lunghezza di `permission_denials` nell'evento `result`.
- `sessionId`.

`parseStream` di `ptc-bench.cjs` non conserva gli input dei `tool_use`: serve un parser proprio.

### File `results.json`

Forma: `{meta:{runId, live:true|false, stub:boolean, model, seed, planned:24, budgetUsd, spentUsd, stoppedForBudget, startedAt, claudeVersion}, rows:[...]}`.

- Il file si scrive in modo incrementale dopo ogni riga, in modo atomico: scrittura su un file temporaneo e poi rename.
- La ripresa con `--resume` salta le righe già presenti, identificate dalla chiave `block` + `variant`.
- Accanto al file si scrive `tabella.md`, con una riga Markdown per ogni riga di `results.json`.

### Guardia di spesa

La sessione reale parte solo con tutte queste condizioni:

- `PTC_BENCH_V3_LIVE=1`;
- `--budget-usd` numerico, maggiore di 0 e al massimo 10;
- `--out` presente.

Altrimenti il programma esce con codice 2 senza avviare processi.

Prima di avviare ogni nuova riga, il runner confronta `spentUsd`, cioè la somma di `costUsd`, con il budget. Se `spentUsd >= budgetUsd` si ferma, imposta `stoppedForBudget:true` e lascia il file valido. Il controllo è per riga, non per blocco.

### CLI

- `node tools/ptc-bench/live-v3.cjs run --out <results.json> --budget-usd <N> [--seed S] [--resume]`.
- `node tools/ptc-bench/live-v3.cjs check-results --in <results.json>` esce con 0 solo se tutte queste condizioni valgono:
  - il file è conforme allo schema;
  - `meta.live === true` e `meta.stub === false`;
  - ogni riga ha variante `A` o `C`;
  - le chiavi `block` + `variant` sono uniche e appartengono al piano ricalcolato con `planRuns` dal `meta.seed`;
  - `discard` vale `null`, `guardia-init` o `processo`, e nessun altro valore;
  - per ogni riga non scartata, `exact` coincide con il confronto tra `answer` e l'oracolo ricalcolato da `generate(seed, size)`: con `answer` uguale a `null`, `exact` deve essere `false`;
  - `costUsd` è un numero maggiore o uguale a 0;
  - `rows.length === meta.planned`, oppure `meta.stoppedForBudget === true` con `meta.spentUsd >= meta.budgetUsd`;
  - `spentUsd` coincide con la somma dei `costUsd`, con tolleranza 1e-9;
  - c'è almeno una riga valida per ciascuna variante.

  In caso contrario esce con 1 e stampa i motivi.
- Il modulo esporta `planLive`, `promptFor`, `claudeArgs`, `parseLiveStream`, `classifyPtc`, `checkInit`, `scoreAnswer`, `sessionEnv`, `checkResults`, `summaryLines` e `runLive`.

### `summaryLines(results)`

Restituisce, in quest'ordine e con il testo esatto, le righe usate dalla fase 03. Le percentuali sono `(x*100).toFixed(1)+'%'`; un valore `null` diventa `n/d (<motivo>)`. Si usano solo le righe con `discard === null`, mappate su `report` e `decisionTable` di `metrics-v3` con i campi `block`, `scenario`, `variant`, `exact`, `costUsd` e `retries`.

1. `- righe pianificate: <meta.planned>`
2. `- righe eseguite: <rows.length>`
3. `- righe valide: <n>`
4. `- spesa costUsd: <spentUsd.toFixed(4)> USD`
5. Per A e poi per C: `- variante <V>: accuratezza <pct>, costo per successo <cps.toFixed(4)|n/d (motivo)> USD, p95 costo <p95.toFixed(4)|n/d>`
6. `- risparmio C su costUsd (metrics-v3): <pct|n/d (motivo)>, IC95 [<pct|n/d>, <pct|n/d>], p95 ratio <x.toFixed(2)|n/d>`
7. `- risparmio C su modelEquivalent (mediane): <pct|n/d (motivo)>`, calcolato come `1 - mediana(C)/mediana(A)` sulle righe valide con `modelEquivalent` numerico.
8. `- decisione C (metrics-v3): <testo di DECISIONS>`
9. Per B01..B04: `- <S>: A <exact>/<valide>, C <exact>/<valide>, ricette <somma recipe in C>, piani liberi <somma freePlan in C>`

## Test richiesti (`tests/ptc-bench-v3-live.test.cjs`)

I test sono scritti con TDD, prima del codice, e non avviano sessioni reali. Coprono:

- Ambiente:
  - `sessionEnv` rimuove `CLAUDE_CONFIG_DIR` e `CARONTE_PTC_MCP` anche se presenti nella base e non modifica l'oggetto di partenza;
  - in `runLive`, con lo stub `claude` che registra il proprio `process.env` su file, l'ambiente della sessione non contiene `CLAUDE_CONFIG_DIR` né `CARONTE_PTC_MCP`, in A e in C;
  - l'installazione iniettata riceve invece `CLAUDE_CONFIG_DIR` temporaneo, più `CARONTE_PTC_MCP=off` solo per A.

- Piano: 24 righe, solo A e C, solo lo stato freddo, le size attese, ogni blocco con A e C una volta.
- `promptFor`: la forma JSON richiesta per ciascuno scenario, il suggerimento della ricetta solo in C e il testo identico per il resto.
- `claudeArgs`: gli argomenti esatti per A e per C.
- Parser e `classifyPtc`:
  - ricetta, piano libero e `plan` non parsabile;
  - errori `E_*`, `retries`, `permission_denials`, `costUsd`, `numTurns`;
  - la guardia di init in entrambe le direzioni.
- `scoreAnswer`:
  - una risposta corretta con le chiavi in ordine diverso;
  - una risposta errata;
  - B01 con prima riga vuota;
  - B04 con parità nella classifica `top5`;
  - un JSON circondato da testo o da un blocco di codice;
  - una risposta senza JSON;
  - un evento `result` con subtype `error_max_turns` o `error_max_budget_usd`. In questi due casi l'esito atteso è `discard:null`, `answer:null` ed `exact:false`, e la riga è contata da `summaryLines` e da `report`.
- Guardia di spesa:
  - l'uscita con codice 2 senza `PTC_BENCH_V3_LIVE`, con budget 0, con budget oltre 10 o senza `--out`;
  - l'arresto per budget prima di una nuova riga;
  - la ripresa con `--resume`.
- `runLive` end-to-end con `PTC_BENCH_CLAUDE`, che punta a uno script stub scritto in una cartella temporanea e restituisce stream-json sintetici, e con l'installazione iniettata. Il risultato poi supera `checkResults` dopo aver forzato `meta.live` e `meta.stub` come in un file reale.
- `checkResults`: fallisce con `stub:true`, con un motivo di scarto diverso da `guardia-init` e `processo`, con `exact:true` e `answer:null`, con un `exact` falsificato, con un blocco duplicato o estraneo al piano, con righe mancanti senza `stoppedForBudget`, con `spentUsd` incoerente.
- `summaryLines`: righe esatte su un risultato sintetico, compreso un caso con valori `null`.

Requisiti per il mutator:

- Le fixture stanno solo in cartelle temporanee, copiate con `fs.cpSync(..., {dereference:true})` se servono.
- Nessuna lettura di file reali del repository attraverso il runner PTC.
- I `require` sono relativi a `__dirname`, perché i test devono funzionare con una root che contiene symlink.

## Comandi dalla root

- Test mirati, che sono anche il verify della fase: `node --test tests/ptc-bench-v3-live.test.cjs tests/ptc-bench-v3.test.cjs`.
- Il worker esegue solo questi test. La suite completa, crapper e mutator li esegue l'orchestratore dopo la revisione del diff, con questo comando:

  ```
  NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/ptc-bench-v3-live.test.cjs" tools/ptc-bench/live-v3.cjs
  ```

  Gli obiettivi sono CRAP<10 e dryer>=0.8. I mutanti sopravvissuti vanno uccisi con test o motivati come equivalenti nell'handoff.

## Divisione del lavoro

- Worker:
  - scrive test e modulo;
  - esegue i test mirati;
  - scrive l'handoff.
- Orchestratore:
  - esegue gate e check ICM;
  - legge il diff;
  - esegue suite completa, crapper e mutator.
- In questa fase nessuno esegue sessioni reali né `run` senza stub.

## Handoff (`output/ptc-bench-v3-live-001/handoff.md`)

L'handoff riporta:

- il log Keep a Log delle azioni e dei motivi;
- le funzioni esportate;
- l'esito dei test mirati, con il numero di test;
- la forma di `results.json`;
- il comando esatto per la fase 02;
- i limiti noti, per esempio la versione di `claude` non verificata.

## Criterio di arresto

La fase è chiusa quando il verify è verde, l'handoff è scritto e nessun file fuori dal perimetro è stato modificato. In caso di ostacolo, per esempio un'API di `scenarios-v3` diversa da quella descritta, il worker si ferma con `BLOCCATO` e riporta l'evidenza, senza cambiare i moduli esistenti.
