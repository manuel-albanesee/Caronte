# 01_registrazione — FSR come server MCP nativo

## Decisioni dell'utente
Registrazione in `.mcp.json` della root del progetto, modalità `--registry`, nome server `fsr` (tool `mcp__fsr__*`).

## Fatti verificati
- FSR è installato da `fsr-setup.cjs` (venv in `<root>/.caronte/.fsr/venv`, `paths(env, home, platform, root).python`; base = `caronteHome.fsrHome(root, env)`). Manca solo la registrazione MCP.
- Comando server: `<python> -I -m fastskillretrieval --state <state> --source-root <root> --registry serve`. `--state`, `--source-root`, `--registry` sono opzioni globali PRIMA di `serve`.
- `init-index --agent claude --project <root>` scrive in `<fsrHome>/index/claude` (agent_index.index_dir = FSR_HOME/index/<agent>), dove sta `registry.sqlite3`. Quindi `--state` = `path.join(fsrHome, 'index', 'claude')`.
- Con `--registry` i tool sono: search_capabilities, plan_capabilities, prepare_capability_use, load_capability, read_capability_resource, registry_diagnostics (lettura); discover_capabilities, inspect_capability_source, submit_capability_descriptor, publish_catalog (operatore).

## Da fare
1. Nuovo modulo `fsr-mcp.cjs` (root, kebab-case) con funzione pura che, dati root/env/platform, costruisce la voce `{ command: <python del venv>, args: ['-I','-m','fastskillretrieval','--state',state,'--source-root',root,'--registry','serve'], env: { FSR_HOME: fsrHome, PYTHONDONTWRITEBYTECODE: '1' } }` e il merge idempotente in `.mcp.json` (`mcpServers.fsr`): preserva gli altri server e chiavi, ripara la voce se manca o differisce, non duplica, non riscrive se già uguale. Percorsi derivati da caronte-home/fsr-setup, nessun assoluto fisso, python in `venv\Scripts\python.exe` su Windows.
2. In `install.cjs`, nella pianificazione (dove esiste `fsr` / `manageEcc`), pianifica `.mcp.json` con `plan(...)` come per gli altri file e aggiorna `settings.local.json` (stesso oggetto `settings` già costruito): `permissions.allow` con `mcp__fsr__search_capabilities`, `mcp__fsr__plan_capabilities`, `mcp__fsr__prepare_capability_use`, `mcp__fsr__load_capability`, `mcp__fsr__read_capability_resource`, `mcp__fsr__registry_diagnostics` (merge senza duplicati, preserva voci esistenti); discover/inspect/submit/publish NON in allow. Aggiungi `fsr` a `enabledMcpjsonServers` (merge senza duplicati) se necessario perché il server di `.mcp.json` sia abilitato. Deve funzionare in `--dry-run` (nessuna scrittura), `--verify` (se fa verifiche dei file, includi la voce MCP senza falsi errori) e `caronte update` (verifica che update passi da install; altrimenti collega lì). Solo quando FSR è gestito (stessa condizione di `planFsr`). Rispetta backup/rollback esistenti.
3. Se `fsr-mcp.cjs` va distribuito/copiato (package.json `files`, previous-files.json, auto-update), aggiorna ciò che serve guardando come è trattato `fsr-setup.cjs`.
4. Test in `tests/fsr.test.cjs`: voce creata; idempotenza (seconda esecuzione = nessun cambio); preservazione di altri server e chiavi; riparazione di voce manca/diversa; allow dei soli tool di lettura senza duplicati e senza tool operatore; `enabledMcpjsonServers`.
5. Note brevi in README.md, README.it.md, GUIDA.md (dove si parla di FastSkillRetrieval): server MCP `fsr` registrato in `.mcp.json`, modalità registry, tool di lettura consentiti senza prompt, gli altri con conferma.
6. Verifica reale (non solo test): lancia il comando generato per `C:\git\TEST` (venv `C:\git\TEST\.caronte\.fsr\venv\Scripts\python.exe`, state `C:\git\TEST\.caronte\.fsr\index\claude`, source-root `C:\git\TEST`, env FSR_HOME) via stdio con uno script in `$env:TEMP` o nel percorso scratch (fuori dal repo): initialize + notifications/initialized + tools/list; riporta i nomi dei tool. Non modificare C:\git\TEST.

## Fuori perimetro
Nessun altro file; non toccare hook, `.claude/routing`, `.icm`.

## Esito
Scrivi l'handoff in `.icm/fsr-mcp/01_registrazione/output/fsr-mcp-001/handoff.md` con file toccati, esito dei test mirati e della verifica reale.
