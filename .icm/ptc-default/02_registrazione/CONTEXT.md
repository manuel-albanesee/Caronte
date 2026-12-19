# 02_registrazione: registrazione di default del server MCP "ptc" in install e update

## Obiettivo
Dopo `node install.cjs <progetto>` (install o update, anche senza `--ecc-full`) il progetto ha in `.mcp.json` la voce `ptc` che avvia `tools/ptc-local/ptc-mcp-server.cjs` del progetto, e in `.claude/settings.local.json` le sole regole di lettura `mcp__ptc__ptc_run` e `mcp__ptc__ptc_validate` più `ptc` in `enabledMcpjsonServers`. Con `CARONTE_PTC_MCP=off` la voce e le regole scritte da Caronte non ci sono. In più, `install.cjs` riconosce come non personalizzate le versioni rilasciate (HEAD attuale) dei file distribuiti che le fasi 03 e 04 modificheranno.

## Fatti verificati (letti nel repository)
- `fsr-mcp.cjs` (root) esporta `SERVER`, `READ_TOOLS`, `allowRules`, `serverEntry(root, env, platform, home)`, `mergeMcp(existing, entry)` e `mergeSettings(settings)`. `mergeMcp` è idempotente, preserva gli altri server e dà errore se `.mcp.json` non è un oggetto. `mergeSettings` aggiunge le regole allow di lettura ed `enabledMcpjsonServers` senza duplicati.
- `install.cjs`:
  - `fsr-mcp.cjs` NON viene copiato nel progetto: lo richiede il kit stesso in modo pigro (`require('./fsr-mcp.cjs')` alla riga 204), dentro `if (fsr)`, con `fsr = manageEcc ? planFsr({root}) : null` (riga 145). Oggi quindi la registrazione MCP avviene solo con manageEcc, cioè dalla CLI.
  - Righe 202-209: legge `.mcp.json` rimuovendo il BOM, poi esegue `plan('.mcp.json', ...)` e `fsrMcp.mergeSettings(settings)`. Segue `plan(localSettingsFile, ...)` (riga 210). Tutto passa da backup/rollback, `--dry-run` e `--verify`.
  - `kitAsset` (righe 18-23) copia `tools/ptc-local/*` e `.claude/*`, quindi `tools/ptc-local/ptc-mcp-server.cjs` arriva già nel progetto. Non copia i file in root.
  - `planAsset` (righe 59-78): un file di destinazione esistente e diverso è un «Conflitto, file personalizzato», salvo che il suo hash sha256 (`hash`, riga 12, anche nella versione normalizzata LF) compaia nell'elenco `known`, che legge le chiavi di `previous-files.json` (righe 62-65), oppure in `installedFiles` (presente solo con auto-update). La CLI manuale non passa `installedFiles`.
- `tests/routing.test.cjs` (righe 371-395) e `tests/auto-update.test.cjs` (riga 57) copiano in un kit temporaneo un elenco fisso di file in root (`install.cjs`, `previous-files.json`, `rtk-setup.cjs`, ...) che NON comprende `fsr-mcp.cjs` né `ptc-mcp.cjs`, e chiamano `install(...)` senza manageEcc. Se `install.cjs` richiedesse `./ptc-mcp.cjs` in testa al file, quei test fallirebbero.
- `previous-files.json` ha già voci per `.claude/routing/policy.cjs`, `.claude/routing/delivery.cjs` e `.claude/settings.routing.example.json` (chiavi `v26Hashes`, `coordinatorStopHashes` e altre), che però sono versioni più vecchie dell'HEAD attuale. Nel repository non esiste uno strumento che rigeneri gli hash: si calcolano con la stessa funzione `hash` di `install.cjs`.
- I file nuovi (`ptc-mcp-server.cjs`, `ptc-mcp.cjs`) non hanno bisogno di hash: non ne esistono versioni precedenti (stessa regola applicata nel run `ptc-locale`, fase 06).
- Il server si avvia con `node <root>/tools/ptc-local/ptc-mcp-server.cjs`, con cwd nella root del progetto (handoff della fase 01).

## Decisioni (non rimetterle in discussione)
1. Nuovo `ptc-mcp.cjs` in root, con la stessa API di `fsr-mcp.cjs`: `SERVER = 'ptc'`, `READ_TOOLS = ['ptc_run', 'ptc_validate']`, `allowRules` = `mcp__ptc__ptc_run` e `mcp__ptc__ptc_validate`, `serverEntry(root)`, `mergeMcp`, `mergeSettings`, più `removeMcp` e `removeSettings` per l'opt-out. La parte comune con `fsr-mcp.cjs` (merge della voce e merge delle regole) va fattorizzata senza duplicare codice (dryer >= 0,8). La fattorizzazione non cambia il comportamento osservabile di `fsr-mcp.cjs`.
2. `serverEntry(root)` restituisce `{ command: 'node', args: [<percorso assoluto di tools/ptc-local/ptc-mcp-server.cjs nella root di destinazione>] }`. Il comando è `node` e non `process.execPath`, così la voce resta stabile tra macchine e tra aggiornamenti di Node. Se serve una scelta diversa, va motivata nell'handoff.
3. `install.cjs` registra `ptc` per default in ogni chiamata a `install(...)`, indipendentemente da `manageEcc` e da FSR, così funziona anche senza `--ecc-full` e nei test che non avviano FSR. Il require di `./ptc-mcp.cjs` resta pigro, dentro la funzione che lo usa: in questo modo `tests/routing.test.cjs` e `tests/auto-update.test.cjs` restano verdi senza modifiche. Se il worker sceglie invece di aggiungere `ptc-mcp.cjs` agli elenchi di quei test, deve fermarsi e segnalarlo, perché quei test non sono output della fase.
4. `.mcp.json` si legge una volta sola e si scrive con un solo `plan('.mcp.json', ...)` che applica in sequenza FSR (se attivo) e PTC: due `plan` sullo stesso file con lo stesso `before` perderebbero la prima voce. Lo stesso vale per `settings`, che si muta in memoria prima del `plan(localSettingsFile, ...)` esistente.
5. Opt-out: `CARONTE_PTC_MCP=off` (si confronta il valore normalizzato in minuscolo; ogni altro valore, o la variabile assente, vale come attivo). Con l'opt-out si rimuovono la voce `ptc` da `.mcp.json` e le regole `mcp__ptc__ptc_run`, `mcp__ptc__ptc_validate` e `ptc` da `enabledMcpjsonServers`, ma solo se coincidono con quelle che scrive Caronte. Le altre voci e regole dell'utente restano. Se `.mcp.json` non esiste e l'opt-out è attivo, non si crea.
6. Versioni rilasciate dei file che cambiano nelle fasi 03 e 04: aggiungi a `previous-files.json` una nuova chiave `ptcDefaultHashes` con l'hash sha256 (la funzione `hash` di `install.cjs`, sul contenuto attuale non ancora modificato) di `.claude/routing/policy.cjs`, `.claude/routing/delivery.cjs`, `.claude/settings.routing.example.json` e `.claude/skills/ptc-locale/SKILL.md`. Aggiungi `previous.ptcDefaultHashes?.[rel]` all'elenco `known` di `install.cjs`. Calcola gli hash con un comando node, non a mano, e riporta nell'handoff il comando e i quattro valori. Il blocco CLAUDE.md usa i marcatori e non ne ha bisogno.

## Da fare (TDD, test prima del codice)
1. `tests/ptc-mcp-install.test.cjs`, con directory temporanee e `CLAUDE_CONFIG_DIR` temporaneo. Nell'harness cancella `CARONTE_PTC_MCP`, `CARONTE_ECC_FULL` e `CARONTE_DELEGATION` dall'ambiente (stesso harness di `tests/ptc-local-install.test.cjs`). Il test non avvia FSR, non usa la rete e non scarica nulla. Casi:
   - `install(root, false, null, true)` crea in `.mcp.json` la voce `ptc` con `command: 'node'` e args che puntano a `<root>/tools/ptc-local/ptc-mcp-server.cjs`, e quel file esiste nel progetto;
   - in `settings.local.json` ci sono le due regole allow e `ptc` in `enabledMcpjsonServers`, nessuna regola di scrittura `mcp__ptc__*`;
   - il merge preserva un server dell'utente già presente in `.mcp.json` e le sue regole allow;
   - una seconda esecuzione lascia `changed` vuoto e i byte di `.mcp.json` e `settings.local.json` identici;
   - una voce `ptc` diversa viene riparata;
   - un `.mcp.json` che non è un oggetto produce un errore chiaro;
   - con `CARONTE_PTC_MCP=off` la voce e le regole Caronte vengono rimosse e quelle dell'utente restano; senza `.mcp.json`, nessun file viene creato;
   - `--dry-run`, o la funzione equivalente, non scrive nulla;
   - FSR e PTC insieme: chiamando le funzioni pure di merge in sequenza su un `.mcp.json` con `fsr`, entrambe le voci restano;
   - conflitto e versione rilasciata: in un kit temporaneo il cui `previous-files.json` ha in `ptcDefaultHashes` l'hash di un contenuto fittizio per `.claude/skills/ptc-locale/SKILL.md`, un progetto con quel contenuto si aggiorna senza conflitto, mentre un contenuto diverso e non elencato dà «Conflitto, file personalizzato»;
   - `previous-files.json` contiene `ptcDefaultHashes` con le quattro chiavi della decisione 6, ciascuna un esadecimale di 64 caratteri. Il test NON confronta questi valori con il contenuto attuale dei file, che le fasi 03 e 04 cambieranno.
2. Implementa `ptc-mcp.cjs`, la fattorizzazione con `fsr-mcp.cjs` e le modifiche a `install.cjs` (decisioni 3-6).
3. Esegui solo i test mirati: `node --test --test-concurrency=1 tests/ptc-mcp-install.test.cjs tests/ptc-local-install.test.cjs`. Il secondo è la regressione dell'installazione della PTC e deve restare verde senza modifiche. Se tocchi `fsr-mcp.cjs`, aggiungi `tests/fsr.test.cjs` ai test del piano.
4. Qualità: complessità <= 9 per ogni funzione nuova o toccata. crapper, dryer e mutator li esegue l'orchestratore.

## Fuori perimetro
`.claude/routing/*`, `.claude/hooks/*`, `.claude/settings.routing.example.json`, CLAUDE.md e documentazione (fasi 03 e 04), `tools/ptc-local/*`, `tests/routing.test.cjs` e `tests/auto-update.test.cjs`. `fsr-mcp.cjs` si tocca solo per la fattorizzazione della decisione 1.

## Esito
Handoff in `.icm/ptc-default/02_registrazione/output/ptc-default-001/handoff.md`. Contiene: azioni e motivi (Keep a Log), comando e valori di `ptcDefaultHashes`, test mirati eseguiti con esito, eventuali mutanti attesi.
