# Handoff fase 01_contratto (ptc-locale-001)

## Log azioni e motivi
- Letto `.icm/ptc-locale/01_contratto/CONTEXT.md`: contratto vincolante, 15 sezioni.
- Letti in modo mirato `icm.cjs` (righe 1-130 e export), `coordinator-budget.cjs`, `policy.cjs` (righe 122-141, 333-349), `telemetry.cjs` (righe 20-39), `delivery.cjs` e `fsr-*` solo per export e spawn, per decidere i punti aperti.
- Scritto `docs/Caronte_PTC_Locale_Contratto.md` con le 15 sezioni e i termini richiesti dalla verifica (Grammatica, Operazioni, Tool esposti, Limiti, Determinismo, Log di esecuzione, Errori, Budget, Esempi, Fuori scopo, Misura, maxCalls, deadlineMs, maxOutputBytes, realpath, E_PATH_DENIED).
- Nessun comando eseguito, nessun altro file toccato.

## Decisioni sui punti aperti
- `icmStatus`: incluso. `.claude/routing/icm.cjs` esporta `loadRun` e `status` (riga 184); `status` usa solo `fs`, `spawnSync` serve solo a `check`. Output ridotto a `runId`, `next`, `stages[{id, ok, reason}]`.
- `fsrSearch`: fuori scopo. `.claude/routing/fsr-index.cjs` esporta `startIndexing`, `fsrHome`, `fsrPython` e avvia Python con `spawn`; `fsr-mcp.cjs` esporta solo configurazione MCP. Nessuna funzione di ricerca richiamabile in-process.
- Collocazione log: `<git-dir>/claude-routing-work/ptc-local/runs.jsonl`. Evidenza: `delivery.cjs` riga 38 usa `git rev-parse --absolute-git-dir` più `claude-routing-work`.
- Aggancio al budget: oggi mancante. Il contatore è `state.reads` nel file di sessione di `policy.cjs` (`coordinatorPre`, righe 343-348), che conta solo `Read` e `Grep`, e il runner non conosce `session_id`. Requisito per la fase 02: il runner scrive `calls.jsonl` in `ptc-local/`; `coordinatorPre` somma i record successivi a un marcatore `ptcSeenAt` (nuovo campo di `readState`) e il matcher deve includere `Bash`. Il costo proposto è 1 lettura per chiamata. Nessuna API inventata.
- Timeout: proposta di `worker_thread` con script fisso, terminato alla scadenza, per fermare anche un ReDoS. Da verificare in fase 02.

## Domande per l'utente
1. Compiti di riferimento della misura: vanno bene i tre proposti (titoli dei doc, top 10 occorrenze di un termine, stato di due run ICM)?
2. Soglia della misura: confermi il 20% di riduzione dei byte nel contesto, per ciascun compito, con arresto se la mediana non la raggiunge?
3. Costo di una chiamata interna sul budget: 1 lettura per chiamata (proposto) o una conversione più favorevole?
4. Default dei limiti (`maxCalls` 50 con tetto 200, `deadlineMs` 10000 con tetto 30000, `maxOutputBytes` 16384 con tetto 65536): vanno bene?

## Criteri c1-c3
- Esito: documento e handoff scritti.
- Prova: i file sopra; la verifica la esegue l'orchestratore con `node .claude/routing/icm.cjs check .icm/ptc-locale/run.json 01_contratto`, non eseguita da me.
- Vincolo aperto: aggancio al budget da realizzare in fase 02; soglia e compiti in attesa dell'utente.
