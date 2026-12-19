# 01b_qualita — refactoring di qualità del server MCP PTC (ub-mode, seconda metà)

## Obiettivo
Portare `tools/ptc-local/ptc-mcp-server.cjs` entro le soglie ub-mode senza cambiarne il comportamento osservabile: ogni funzione con complessità ciclomatica <= 9 e CRAP < 10. Uccidere con test i mutanti sopravvissuti che l'orchestratore elenca nel brief.

## Fatti verificati
- crapper (lanciato dall'orchestratore dopo la 01_server) misura `startServer` CC 11 e `callTool` CC 10. Le altre funzioni sono entro la soglia.
- `startServer(input, output)` (righe 99-120) contiene tre parti: lo split per riga del buffer, lo scarto dei messaggi oltre `MAX_LINE` (1 MiB) con lo stato `discarding`, che risponde una sola volta con `-32600`, e il flush dell'ultima riga senza newline su `end`.
- `callTool(params)` (righe 54-63) contiene: il controllo del nome del tool (ignoto -> `{ invalid }`, che diventa `-32602`), la normalizzazione di `arguments`, il controllo di `plan` (stringa non vuota, altrimenti `E_SCHEMA` con `isError: true`), `expect` solo per `ptc_run`, e `runPlan` con `{ root: process.cwd(), validateOnly, expect, useWorker: true }`.
- Il file esporta `{ startServer, handleLine, TOOLS }` e si avvia con `require.main === module`. Gli export restano invariati: sono usati da `tests/ptc-mcp-server.test.cjs` e, nelle fasi successive, dal lanciatore e dall'installer.
- La 01_server ha la ricevuta `pass` e il suo handoff è in `.icm/ptc-default/01_server/output/ptc-default-001/handoff.md`.

## Da fare (TDD: prima i test, poi il refactoring)
1. Leggi l'elenco dei mutanti sopravvissuti nel brief dell'orchestratore. Per ciascuno aggiungi a `tests/ptc-mcp-server.test.cjs` un caso che oggi passa sul codice corretto e fallirebbe sul mutante. Se un mutante è equivalente, motivalo nell'handoff e non scrivere un test finto.
2. Casi minimi da coprire se non lo sono già, perché sono i rami che il refactoring tocca:
   - riga esattamente di `MAX_LINE` caratteri accettata, e riga di `MAX_LINE + 1` scartata;
   - un messaggio oltre 1 MiB arrivato in più chunk riceve un solo errore `-32600`, e la riga successiva valida riceve la sua risposta;
   - ultima riga senza newline elaborata su `end`; righe vuote o di soli spazi ignorate;
   - `arguments` assente o non oggetto -> `E_SCHEMA`; `plan` vuoto o non stringa -> `E_SCHEMA`;
   - `expect` ignorato da `ptc_validate` e passato da `ptc_run`; tool ignoto -> `-32602`.
3. Poi il refactoring: estrai funzioni piccole con nome (ad esempio uno splitter di righe con stato esplicito e una funzione che costruisce le opzioni di `runPlan`) finché ogni funzione ha CC <= 9. Messaggi, codici di errore, ordine delle risposte ed export restano identici.
4. Test: `node:test`, fixture in directory temporanee (`fs.mkdtempSync` sotto `os.tmpdir()`, `cpSync` con `dereference: true` se copi file), nessuna lettura di file reali del repository attraverso il runner. Devono funzionare con root contenente symlink e con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`, perché il mutator li esegue così. Nessun processo figlio residuo: chiudi stdin e attendi `exit`.
5. Esegui soltanto `node --test tests/ptc-mcp-server.test.cjs`. crapper, dryer, mutator e la suite completa li esegue l'orchestratore.

## Fuori perimetro
Solo `tools/ptc-local/ptc-mcp-server.cjs`, `tests/ptc-mcp-server.test.cjs` e l'handoff. Non modificare `tools/ptc-local/ptc-local.cjs`, `ptc-mcp.cjs`, `install.cjs`, hook, `.claude/routing`, settings né altri test. Nessuna nuova funzionalità.

## Nota operativa per l'orchestratore
Questa fase riscrive due output della 01_server (il server e il test). Per `icm.cjs` (righe 82-83) la ricevuta della 01_server smette quindi di essere corrente («output modificati»), e `check 01b_qualita` fallirebbe al gate sulla dipendenza. Dopo la consegna del worker, la sequenza è: `check 01_server` (stessa verifica, rifirma i nuovi output), poi `check 01b_qualita`.

## Esito
Handoff in `.icm/ptc-default/01b_qualita/output/ptc-default-001/handoff.md` con:
- CC prima e dopo di ogni funzione toccata;
- elenco dei mutanti ricevuti, ciascuno con il test che lo uccide oppure il motivo per cui è equivalente;
- comando ed esito dei test mirati;
- log delle azioni e dei motivi (Keep a Log).
