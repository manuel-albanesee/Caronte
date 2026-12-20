# 01_script: script di benchmark A/B della PTC locale

## Obiettivo

Scrivere `tools/ptc-bench/ptc-bench.cjs`, uno script che misura in sessioni `claude -p` reali i token fatturati e il costo con la PTC locale attiva (ON) e disattivata (OFF). Scrivere anche `tests/ptc-bench.test.cjs`, che prova lo script con un `claude` finto, senza spesa e senza rete. Le fasi da 02 a 08 lanciano lo script nel loro `verify`, quindi i flag e il formato descritti qui sono un contratto: non vanno rinominati.

## Fatti

- Finora l'unica evidenza sono i byte: [misura.md](../../ptc-locale/03_misura/output/ptc-locale-001/misura.md) riporta una riduzione mediana del 68,3% su 3 compiti. Il lookup singolo costa il 137,5% in più. Non sono token fatturati e i piani li ha scritti l'orchestratore.
- [Caronte_PTC_Default.md](../../../docs/Caronte_PTC_Default.md) documenta il server MCP `ptc`:
  - espone i tool `ptc_run` e `ptc_validate`;
  - lo registra `install.cjs` tramite `ptc-mcp.cjs`;
  - si disattiva con `CARONTE_PTC_MCP=off`, che `planMcp` in `install.cjs` legge da `process.env`.
- `install.cjs` esporta `install(target, dry, configureRtk, enableFullEcc, opts)` e lancia un errore se `target` è la cartella del kit. Per un'installazione completa la forma è `install(root, false, null, true)`.
- `tools/ptc-local/token-usage.cjs` fissa i pesi del costo relativo: input 1, cacheCreation 1.25, cacheRead 0.1. `inputEquivalent = round(input + 1.25*cacheCreation + 0.1*cacheRead)`. Lo script usa gli stessi pesi, importandoli o replicando la formula con un test che li confronta.
- Il budget del coordinatore (`.claude/hooks/coordinator-budget.cjs`) esenta le letture di file `.md`. Le fixture sono `.md`, quindi anche k=20 letture dirette non vengono bloccate dal budget. `ptc_run` conta come 1 lettura.
- `ricerca-haiku` (`.claude/agents/ricerca-haiku.md`) ha i tool `ptc` nel profilo. Una delega dal progetto temporaneo passa dai validatori del routing, quindi servono un brief a sei sezioni e un indice FSR raggiungibile.
- `claude -p` funziona anche con l'abbonamento, senza API key. Con l'abbonamento `total_cost_usd` è un costo equivalente a listino, non un addebito: va riportato così.

## Input

- `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `tools/ptc-local/token-usage.cjs`
- `docs/Caronte_PTC_Default.md`, `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`
- `.claude/agents/ricerca-haiku.md`, `CLAUDE.md`

Non leggere altro, salvo i simboli puntuali che servono per chiamare `install`.

## Da fare

### Interfaccia a riga di comando (contratto)

```
node tools/ptc-bench/ptc-bench.cjs --cell <overhead|overhead-delega|k1|k3|k5|k10|k20>
  --reps <n> --out <cartella> [--model <alias>] [--run-timeout-ms <ms>]
  [--deadline-ms <ms>] [--max-attempts <n>]
```

- `--cell`: un solo nome tra quelli elencati; qualsiasi altro nome è un errore (exit 2).
  - `overhead`: compito banale senza strumenti. Il prompt chiede di rispondere solo `OK`, senza usare tool. Risposta corretta: testo che, tolti gli spazi, è `OK`.
  - `overhead-delega`: il prompt chiede al coordinatore una sola delega all'agent `ricerca-haiku`. Il brief è a sei sezioni (OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA), con `ROUTING: ricerca` in VINCOLI, `ECC_QUERY` ed `ECC_TOOLS: []` con `FSR_SKIP: benchmark` in INPUT. Il subagent deve restituire il titolo di `docs/doc-01.md` (una fixture). Risposta corretta: contiene quel titolo. Una ripetizione senza tool_use `Agent`/`Task` non è valida.
  - `kN`: N fixture `docs/doc-01.md` … `docs/doc-NN.md`, ciascuna con un titolo `# ` unico e generato in modo deterministico (per esempio da un seed fisso) e qualche riga di corpo. Il prompt chiede di elencare il titolo di ciascun file `docs/*.md` in ordine alfabetico, senza delegare e senza modificare file. Risposta corretta: contiene tutti i titoli, nell'ordine atteso. Una ripetizione che usa `Agent`/`Task` non è valida.
- `--reps`: ripetizioni valide richieste per braccio (ON e OFF).
- `--out`: cartella di destinazione, creata se manca. Lo script vi scrive solo `results.json` e `table.md`.
- `--model`: passato a `claude --model`. Il modello realmente usato si legge da `modelUsage` e si registra.
- `--run-timeout-ms` (default 90000): uccide la singola sessione oltre il limite e la registra come errore.
- `--deadline-ms` (default 540000): oltre questo tempo complessivo non avvia nuove sessioni, salva e termina con exit 1 e il messaggio `INCOMPLETO: rilanciare per riprendere`.
- `--max-attempts` (default `reps + 3`): tentativi totali per braccio. Superati senza raggiungere `reps` valide, exit 1.

### Esecuzione di una cella

1. Crea un progetto temporaneo per braccio sotto `os.tmpdir()`, con prefisso `ptc-bench-`:
   - `git init` e le fixture della cella. Non scrivere un `CLAUDE.md` proprio: vale quello portato dall'installazione, come in un progetto reale.
   - Installa Caronte con `install(root, false, null, true)` in un processo figlio Node, con:
     - `CLAUDE_CONFIG_DIR` temporaneo dedicato all'installazione, così la config globale dell'utente non viene toccata;
     - `CARONTE_PTC_MCP=off` solo per il braccio OFF.
   - Nessuna variabile d'ambiente va impostata o lasciata nel processo padre.
   - Poi esegue `git add -A` e `git commit` con autore fittizio passato via `-c user.name=… -c user.email=…`, per avere una baseline pulita.
2. Alterna le ripetizioni ON e OFF (ABAB…): il primo braccio di ogni coppia si alterna, così la prompt cache non favorisce sempre lo stesso braccio. Prima di ogni ripetizione riporta il progetto alla baseline (`git checkout -- .` e `git clean -fdx`), che rimuove anche `.claude/skill-suggestions.jsonl` e qualsiasi file scritto dagli hook.
3. Lancia `claude -p "<prompt>" --output-format stream-json --verbose --model <m> --max-turns 12 --max-budget-usd 1`:
   - `cwd` è il progetto temporaneo; stdin è `ignore`;
   - si usano l'ambiente e l'autenticazione normali dell'utente, senza il `CLAUDE_CONFIG_DIR` temporaneo;
   - si aggiungono `CARONTE_SKILL_INDEX` e `FSR_HOME` che puntano a `<repo>/.caronte/.fsr` se quella cartella esiste. Il repo è risolto da `__dirname`, non da `process.cwd()`.
   - Eseguibile: env `PTC_BENCH_CLAUDE` se impostata, altrimenti `claude`. Se il percorso finisce in `.cjs`/`.js`, lancialo con `process.execPath`. Su Windows, se `claude` non è risolvibile senza shell, cerca `claude.exe`/`claude.cmd` nel `PATH` e lancia i `.cmd` in modo sicuro (argomenti senza interpolazione nella shell).
4. Analizza lo stream:
   - Dal messaggio `system`/`init`: elenco `tools` e `mcp_servers`.
   - Dai messaggi `assistant`: il conteggio dei `tool_use` per nome.
   - Dal messaggio `result`: `usage` (`input_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `output_tokens`), `modelUsage` (per modello), `total_cost_usd`, `num_turns`, `duration_ms`, `is_error`, `result`.
5. Guardia A/B, fail-fast:
   - nel braccio ON `tools` deve contenere `mcp__ptc__ptc_run`;
   - nel braccio OFF non deve contenere nessun tool `mcp__ptc__*`.
   - Se la guardia fallisce, la cella si ferma subito con exit 1 e un messaggio che dice quale braccio e cosa manca (configurazione non valida, non un risultato).
6. Valida la ripetizione: risposta corretta, `is_error` falso, campi di `usage` numerici e vincoli sui tool rispettati. Le ripetizioni non valide restano in `results.json` con il motivo, ma escono dagli aggregati.
7. Elimina i progetti temporanei a fine cella, anche in caso di errore. Non scrivere nel repository nulla al di fuori di `--out`.

### Ripresa

Se `--out/results.json` esiste già con la stessa cella e lo stesso modello, lo script riparte dalle ripetizioni già registrate. Rilanciare il `verify` dopo un `INCOMPLETO` completa la misura senza ripetere le sessioni già valide. Con una cella o un modello diversi, exit 2: non mescolare dati.

### Formato di `results.json` (contratto per la fase 09)

JSON con chiavi ordinate e questi campi:

- intestazione: `schema: 1`, `cell`, `k` (null per le celle overhead), `model`, `reps`, `claudeVersion` (da `claude --version`), `caronteCommit` (da `git rev-parse --short HEAD` del repo), `startedAt`, `finishedAt`;
- `runs[]`, una voce per ripetizione con:
  - `arm` (`on` | `off`), `attempt`, `valid`, `reason`;
  - `usage` (input, cacheCreation, cacheRead, output), `inputEquivalent`, `costUsd`, `modelUsage`;
  - `numTurns`, `durationMs`, `toolUses` (nome → conteggio), `ptcToolsPresent`;
- `summary.on` e `summary.off`, calcolati sulle sole ripetizioni valide:
  - `n`;
  - `median`, `min` e `max` di `inputEquivalent`, `costUsd`, `output`, `numTurns`;
  - totale delle chiamate a tool;
- `summary.delta`: mediana ON meno mediana OFF di `inputEquivalent` e `costUsd`, assoluta e percentuale rispetto a OFF. Più `overlap`: vero se gli intervalli min-max dei due bracci si sovrappongono, quindi differenza non distinguibile dal rumore.

`table.md` riporta in markdown le righe di `summary` e una riga per ripetizione, con soli valori presi da `results.json`.

### Exit code

- 0 solo se entrambi i bracci hanno almeno `reps` ripetizioni valide e i file sono scritti e rileggibili come JSON valido;
- 1 per misura incompleta o guardia fallita;
- 2 per argomenti non validi.

Un esito sfavorevole alla PTC con exit 0 è un risultato valido.

### Sottocomando di report (serve alla fase 09)

```
node tools/ptc-bench/ptc-bench.cjs report --in <results.json> [--in <results.json> …] --out <file.md>
```

Genera un blocco markdown deterministico, delimitato da `<!-- ptc-bench:start -->` e `<!-- ptc-bench:end -->`, che contiene:

- la tabella dell'overhead fisso (ON meno OFF per `overhead` e `overhead-delega`, con `modelUsage` per modello);
- la tabella della curva per k (mediana e min-max per braccio, delta e overlap);
- il punto di pareggio: il k più piccolo con mediana ON < mediana OFF di `inputEquivalent` e `overlap` falso, oppure `non raggiunto nell'intervallo misurato`.

Con lo stesso input produce byte identici.

### Test `tests/ptc-bench.test.cjs`

Test con `node:test`, senza rete e senza `claude` reale. Il `claude` finto è uno script Node in una cartella temporanea passato via `PTC_BENCH_CLAUDE`, che emette uno stream-json plausibile in base al prompt e a una variabile di scenario. Coprire:

- parsing dei flag (cella sconosciuta → 2);
- fixture deterministiche;
- ordine ABAB;
- parsing dello stream (`init`, `tool_use`, `result`);
- `inputEquivalent` con i pesi di `token-usage.cjs`;
- verifica di correttezza per ogni tipo di cella;
- tool vietati che invalidano la ripetizione;
- guardia ON/OFF con fail-fast;
- `--run-timeout-ms` che uccide il processo finto;
- `--deadline-ms` → `INCOMPLETO` ed exit 1, poi ripresa fino a exit 0 senza ripetere le sessioni già valide;
- cella o modello diversi su `results.json` esistente → 2;
- aggregati (mediana, min, max, delta, overlap);
- `table.md` coerente;
- `report` deterministico e punto di pareggio, sia raggiunto sia non raggiunto;
- nessuna variabile `CARONTE_PTC_MCP`/`CLAUDE_CONFIG_DIR` lasciata nel processo del test;
- nessun residuo `ptc-bench-*` in tmp a fine cella.

Per i casi di installazione si può usare l'`install` reale in tmp, se resta entro il timeout, oppure un'iniezione di dipendenza documentata. Almeno un test deve usare l'`install` reale e verificare che il braccio OFF non registri `ptc` in `.mcp.json` e che il braccio ON lo registri.

Vincoli ub-mode: le fixture vanno in cartelle temporanee e le copie con `cpSync` usano `dereference: true`. Il test deve funzionare anche con una root che contiene symlink, perché l'orchestratore lancia il mutator con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. Le funzioni devono avere complessità ≤ 9 (CRAP < 10).

## Output

- `tools/ptc-bench/ptc-bench.cjs`: solo libreria standard di Node più i moduli del kit.
- `tests/ptc-bench.test.cjs`
- `.icm/ptc-bench/01_script/output/ptc-bench-001/handoff.md`, con:
  - flag e formato effettivi;
  - come viene risolto `claude` su Windows;
  - scelte fatte dove questo contratto lascia libertà;
  - log delle azioni e dei motivi (Keep a Log);
  - esito del test mirato.

Non toccare nessun altro file. Non lanciare il `claude` reale: le misure le esegue l'orchestratore nelle fasi 02-08.

## Verifica

`node --test --test-concurrency=1 tests/ptc-bench.test.cjs`, tutto verde. Dopo il check l'orchestratore lancia crapper e mutator su `tools/ptc-bench/ptc-bench.cjs`, con il test mirato come test command.
