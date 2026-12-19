# 02b_dedup — modulo condiviso per la registrazione MCP (fsr e ptc)

## Obiettivo

Eliminare la duplicazione tra `fsr-mcp.cjs` e `ptc-mcp.cjs` estraendo un modulo condiviso `mcp-register.cjs` (root del kit, kebab-case) e uccidere i due mutanti sopravvissuti su `ptc-mcp.cjs`. Il comportamento osservabile resta invariato: stessi export, stessi valori, stessi messaggi di errore.

## Fatti misurati dall'orchestratore (dopo 02_registrazione)

- dryer: duplicato con punteggio 1.00 tra `fsr-mcp.cjs` righe 35-42 (`mergeSettings`) e `ptc-mcp.cjs` righe 39-46 (`mergeSettings`). Soglia ub-mode: punteggio >= 0.8 va eliminato. Restano duplicati anche `object` e `mergeMcp`, da fattorizzare nello stesso modulo.
- mutator su `ptc-mcp.cjs`: 18/20. Sopravvissuti:
  - riga 33 (`removeMcp`): rimozione di `?.` in `servers?.[SERVER]`. Lo uccide un caso `removeMcp` con `existing` oggetto privo di `mcpServers` (es. `{}`): deve restituire `existing` invariato senza lanciare.
  - riga 50 (`removeSettings`): `settings.permissions?.allow` mutato in `settings.permissions.allow`. Lo uccide un caso `removeSettings` con settings privi di `permissions` (es. `{}` o `{ model: 'x' }`): deve restituire i settings senza lanciare e senza aggiungere `permissions`.

## Progetto richiesto

- `mcp-register.cjs` esporta una fabbrica, ad esempio `createMcpRegister({ server, readTools })`, che restituisce `SERVER`, `READ_TOOLS`, `allowRules` e le funzioni `mergeMcp`, `removeMcp`, `mergeSettings`, `removeSettings` (più l'helper `object`/`checkedServers` interno). I messaggi di errore attuali (`'.mcp.json deve essere un oggetto JSON.'`, `'mcpServers in .mcp.json deve essere un oggetto.'`) restano identici.
- `serverEntry` resta specifico di ciascun modulo (fsr usa `fsr-setup.cjs` `paths`, ptc punta a `tools/ptc-local/ptc-mcp-server.cjs`).
- `fsr-mcp.cjs` continua a esportare esattamente `{ SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, mergeSettings }`; `ptc-mcp.cjs` esattamente `{ SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, removeMcp, mergeSettings, removeSettings }`. Nessun export in più né in meno.
- Ogni funzione con complessità ciclomatica <= 9 e CRAP < 10; nessun nuovo duplicato dryer >= 0.8.

## Distribuzione (install.cjs non cambia)

I moduli in root del kit (`fsr-mcp.cjs`, `ptc-mcp.cjs`, `fsr-setup.cjs`) non vengono copiati nei progetti: `install.cjs` gira dal clone del kit e li carica con `require('./...')` relativo a sé. Nei progetti si copiano solo `.claude/` e `tools/ptc-local/`. `package.json` non ha campo `files` e `previous-files.json` contiene solo gli hash dei file copiati nei progetti. Quindi `mcp-register.cjs`, richiesto con `require('./mcp-register.cjs')` dai due moduli, arriva con il clone: `install.cjs`, `package.json` e `previous-files.json` NON vanno modificati. Se il worker trova evidenza contraria, si ferma e lo riporta (BLOCCATO) invece di allargare il perimetro.

## Liste di moduli copiate nei test

`install.cjs` richiede sempre `./ptc-mcp.cjs` (`planMcp` è chiamato senza condizioni), che ora richiederà `./mcp-register.cjs`. Due test copiano un sottoinsieme dei file del kit in una directory temporanea e poi caricano `install.cjs` da lì:

- `tests/routing.test.cjs`, test «l’aggiornamento ignora i settings locali del clone di Caronte» (lista alle righe 375-378);
- `tests/auto-update.test.cjs`, `updaterFiles` in `enable()` (righe 56-60).

Nessuna delle due liste contiene `ptc-mcp.cjs`. Aggiungi `ptc-mcp.cjs` e `mcp-register.cjs` (e `fsr-mcp.cjs` solo se il percorso eseguito lo richiede) alle due liste, senza altre modifiche a quei file. Il worker NON esegue quei due file di test (sono lenti): li esegue l'orchestratore con la suite completa.

## Metodo (ub-mode, test-first)

1. Prima i test rossi in `tests/ptc-mcp-install.test.cjs`: i due casi che uccidono i mutanti (sopra) e un caso che fissa gli export esatti di `fsr-mcp.cjs` e `ptc-mcp.cjs` (`Object.keys` ordinati e valori di `SERVER`, `READ_TOOLS`, `allowRules`).
2. Poi l'estrazione del modulo, fino al verde.
3. Fixture solo in directory temporanee (`fs.mkdtempSync`), `cpSync` con `dereference: true` se si copia qualcosa; nessuna lettura di file reali tramite il runner PTC. I test devono funzionare anche con root contenente symlink (`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`), perché l'orchestratore ci lancerà il mutator.
4. Il worker esegue solo il comando di verify qui sotto.

## Input

`fsr-mcp.cjs`, `ptc-mcp.cjs`, `install.cjs` (solo lettura), `package.json` (solo lettura), `tests/fsr.test.cjs` (solo lettura, righe 132-163 coprono `serverEntry`, `mergeMcp`, `mergeSettings` di fsr), `tests/ptc-mcp-install.test.cjs`, `tests/routing.test.cjs`, `tests/auto-update.test.cjs`, handoff di 02_registrazione.

## Output

- `mcp-register.cjs` (nuovo)
- `fsr-mcp.cjs`, `ptc-mcp.cjs`
- `tests/ptc-mcp-install.test.cjs`
- `tests/routing.test.cjs`, `tests/auto-update.test.cjs` (solo le liste di file copiati)
- `.icm/ptc-default/02b_dedup/output/ptc-default-001/handoff.md`

## Verify

`node --test --test-concurrency=1 tests/fsr.test.cjs tests/ptc-mcp-install.test.cjs` (timeout 600000).

## Ordine dei check (per l'orchestratore)

Questa fase riscrive `ptc-mcp.cjs` e `tests/ptc-mcp-install.test.cjs` (output di 02_registrazione) e `fsr-mcp.cjs` (input di 02): la ricevuta di 02 decade. Dopo il worker: `check 02_registrazione`, poi `check 02b_dedup`, poi `gate 03_policy`. Poi suite completa (compresi `tests/routing.test.cjs` e `tests/auto-update.test.cjs`), crapper e mutator su `mcp-register.cjs`, `fsr-mcp.cjs`, `ptc-mcp.cjs` con test command `node --test tests/fsr.test.cjs tests/ptc-mcp-install.test.cjs`, e dryer sui tre file.

## Fuori perimetro

`install.cjs`, `previous-files.json`, `package.json`, `tools/ptc-local/**`, `.claude/**`, policy, hook, CLAUDE.md, altri test. Nessun cambiamento di comportamento o di messaggi.

## Handoff (Keep a Log)

Azioni e motivi; API della fabbrica; export prima e dopo (identici); i due casi aggiunti e quale mutante uccide ciascuno; righe aggiunte alle liste di routing/auto-update; esito del verify; conferma che `install.cjs` non è cambiato; mutanti o duplicati residui con motivo.
