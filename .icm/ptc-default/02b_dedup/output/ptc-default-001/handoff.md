# Handoff 02b_dedup

## Azioni e motivi
- Creato `mcp-register.cjs`: fabbrica `createRegistration(SERVER, READ_TOOLS)` (export di modulo = la funzione) che restituisce `{ SERVER, READ_TOOLS, allowRules, mergeMcp, removeMcp, mergeSettings, removeSettings }`. Contiene `object`, `checkedServers`, merge e remove prima duplicati/dentro ptc. Funzioni con complessità <= 9.
- `ptc-mcp.cjs`: usa la fabbrica; mantiene `serverEntry` e `serverFile`.
- `fsr-mcp.cjs`: usa la fabbrica (solo `allowRules`, `mergeMcp`, `mergeSettings`); mantiene `serverEntry`. Gli messaggi di errore di `mergeMcp` sono quelli già comuni ai due moduli.
- Export invariati: fsr = SERVER, READ_TOOLS, allowRules, serverEntry, mergeMcp, mergeSettings; ptc = gli stessi più removeMcp, removeSettings.

## Test aggiunti (tests/ptc-mcp-install.test.cjs)
- `removeMcp: existing senza mcpServers resta invariato`: uccide il mutante `servers?.[SERVER]` -> `servers[SERVER]` (ora in mcp-register.cjs).
- `removeSettings: settings senza permissions...`: uccide il mutante `permissions?.allow` -> `permissions.allow`.
- `export esatti di fsr-mcp e ptc-mcp` e `mcp-register: la fabbrica espone il nucleo condiviso`: fissano gli export.

## Liste copiate
- `tests/routing.test.cjs` e `tests/auto-update.test.cjs`: aggiunti `'ptc-mcp.cjs', 'mcp-register.cjs'`. `fsr-mcp.cjs` non aggiunto (install.cjs lo richiede solo nel ramo fsr, non coperto da quei test).

## Riduzione complessita di createRegistration e attese dei test
- mergeMcp, removeMcp, mergeSettings, removeSettings sono ora funzioni di modulo (ricevono server e allowRules); createRegistration le espone con closure sottili, export identici. Aggiunti requireObject e arrayOr per abbassare checkedServers e le merge (prima CC 11 e 7, soglia 9).
- Attese aggiornate: routing.test.cjs (due) e auto-update.test.cjs (una): regole allow dell'utente per prime, poi mcp__ptc__ptc_run e mcp__ptc__ptc_validate; in auto-update anche enabledMcpjsonServers ['ptc']. deepEqual esatti: provano preservazione e assenza di duplicati.

## Stato
- `install.cjs`, `package.json`, `previous-files.json` non modificati.
- Non ho eseguito i test direttamente (il solo comando consentito è il check); l'esito è quello del check. Mutanti/duplicati residui: da misurare dall'orchestratore.
