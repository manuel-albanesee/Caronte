# Handoff 02_registrazione (ptc-default-001)

## Azioni e motivi
- Creato `ptc-mcp.cjs` (API di fsr-mcp.cjs + removeMcp/removeSettings). `fsr-mcp.cjs` NON toccato (non e output del piano): restano duplicati `object`, `mergeMcp` e `mergeSettings` rispetto a fsr-mcp.cjs.
- `install.cjs`: nuove `mcpSteps` e `planMcp` (complessita bassa); un solo `.mcp.json` letto e scritto, FSR (solo con manageEcc) poi PTC; require pigri; opt-out `CARONTE_PTC_MCP=off`; `previous.ptcDefaultHashes?.[rel]` aggiunto a `known`.
- Scritto `tests/ptc-mcp-install.test.cjs` (default, merge, errore, opt-out, dry-run, fsr+ptc, conflitto SKILL, hash).

## ptcDefaultHashes (risolto)
Hash calcolati dal coordinatore con sha256 sui byte (uguali alla versione normalizzata LF); il worker li ha inseriti in `previous-files.json` come oggetto per percorso, come le altre chiavi:
- .claude/routing/policy.cjs = 89a5fa305b7f5567374397df361497f0669adf8e6075c6e8f68c12cc48bac74c
- .claude/routing/delivery.cjs = 92f7149b7787fc90ebda53b0987892f27c9e07dc9fa573bddf0897f2201ed9da
- .claude/settings.routing.example.json = 0bedaf8394282c9fdfe56669c1c0c87f1c2ec08fc66d05e65b13627c93535974
- .claude/skills/ptc-locale/SKILL.md = 365f8d8f7e92b3111495081302eef3742e820d58b198f897456b9354bad6574d

## (storico) BLOCCATO: ptcDefaultHashes
Il worker non puo eseguire `node` (hook: solo il comando di check). `previous-files.json` NON aggiornato; il test sugli hash fallira finche non viene aggiunta la chiave. Comando da eseguire all'orchestratore:
`node -e "const c=require('crypto'),fs=require('fs');const h=b=>c.createHash('sha256').update(b).digest('hex');const o={};for(const r of ['.claude/routing/policy.cjs','.claude/routing/delivery.cjs','.claude/settings.routing.example.json','.claude/skills/ptc-locale/SKILL.md'])o[r]=h(fs.readFileSync(r));const p=JSON.parse(fs.readFileSync('previous-files.json','utf8'));p.ptcDefaultHashes=o;fs.writeFileSync('previous-files.json',JSON.stringify(p,null,2)+'\n')"`
(verificare formattazione/EOL del file con git diff). Valori: non calcolati.

## Check
Vedi esito nel report.

## Correzione test opt-out
- tests/ptc-mcp-install.test.cjs: le due asserzioni sulla sottostringa `mcp__ptc__` nell'intero JSON sono sostituite da controlli su `permissions.allow` (nessuna voce `mcp__ptc__*`) e `enabledMcpjsonServers` (senza `ptc`). Motivo: il matcher del hook coordinator-budget contiene legittimamente `mcp__ptc__ptc_run`.

## Profili agent
- `previous-files.json`: aggiunte a `ptcDefaultHashes` 12 voci (sha256 delle versioni rilasciate precedenti dei profili in `.claude/agents/` con le regole `mcp__ptc__ptc_run`/`ptc_validate`), valori forniti dal coordinatore; le 4 voci esistenti e le altre chiavi invariate.
- `tests/ptc-mcp-install.test.cjs`: test hash esteso a 16 voci; test sulla riga `tools:` dei 12 profili (e assenza in catena-icm, architetto-icm, ricerca-web-haiku); test di aggiornamento senza conflitto di `ricerca-haiku.md` con contenuto fittizio elencato (snapshot con previous-files temporaneo) e conflitto con contenuto non elencato. Fixture solo con readFileSync/writeFileSync, nessun cpSync.
- Limite: il worker non puo eseguire node fuori dal check; i test sono verificati solo dal check.
