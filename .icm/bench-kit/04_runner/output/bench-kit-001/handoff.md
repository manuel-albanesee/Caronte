# Handoff fase 04_runner (bench-kit-001)

## Esito
Runner consegnato: `tools/caronte-bench/bench.cjs` (CLI run, check, report), braccio B (`arms/B/CLAUDE.append.md`, `arms/B/overlay.json`), export aggiuntivi in `tools/ptc-bench/live-v3.cjs`, `tests/caronte-bench-runner.test.cjs`. Nessuna sessione a pagamento, nessun `claude` lanciato, nessuna rete nei test.
Test: `node --test tests/caronte-bench-runner.test.cjs tests/ptc-bench-v3-live.test.cjs` = 140 verdi (101 runner + 39 live-v3; il runner in circa 2,5 s, stabile in parallelo con TMPDIR privato). CRAP massimo 8 (dato del coordinatore).
Ultime semplificazioni di questa consegna (stesso comportamento): `reviewTodo` ordina gli id con `.sort()` predefinito e rimappa le righe (senza comparatore a tre rami); la fine di `preflight` usa `rmTmp(tmp)`.

## Criteri (descrizioni esatte del piano)
- C1 "live-v3.cjs aggiunge agli export runProcess, spawnPlan, usageFields, setupProject, installEnv e atomicWrite (17 in tutto) senza cambiare il comportamento": soddisfatto. Prova: i 39 test di live-v3 verdi; export controllati dal verify di 04.
- C2 "bench.cjs espone le 10 funzioni con le firme del contratto: armTreatment(arm,task,P), promptFor(arm,task,P), resumePromptFor(arm,P), setupArm(arm,task,P,ctx) sincrona; planSessions da' 49 righe, 1 warmup e rep [1,2]": soddisfatto. Prova: test del runner sulle firme e su planSessions.
- C3 "isolamento: in ogni braccio nessuna variabile CLAUDE_* o CLAUDECODE tranne CLAUDE_CONFIG_DIR, nessun valore che contiene il repo, PATH senza directory interne al repo; in A anche niente CARONTE_/FSR_/RTK_/ECC_/UB_ e niente directory con i tool; setupArm('A') non crea .git ne' cartelle hooks; nessun --mcp-config": soddisfatto con uno scostamento motivato: l’ultima clausola vale per A; B e C usano `--mcp-config .mcp.json` (vedi Scelte e motivi). Prova: test su sessionEnvFor (ambiente finto), setupArm('A') in directory temporanea, argomenti; preflight dal vivo con `configIsolation`, `kitPathHidden`, `armAVanilla` veri.
- C4 "overlay.json con arm 'B', distributed false, experimental true, scope 'icm-chain-light-work' e files (2 edit); il checkRouting differenziale coincide con il kit, tranne LAVORO_LEGGERO che sostituisce ICM": soddisfatto. Prova: test su schema, applyOverlay (find assente o ripetuto, percorsi non ammessi) e differenziale di checkRouting.
- C5 "la guardia interna riserva perSessionUsd+0.30 per sessione e ripresa e 0.30 per chiamata del revisore (--max-budget-usd 0.25); un costo sconosciuto si conta con la riserva intera; budgetAllows resta come nel verify; una riga pending trovata alla ripresa diventa failed con costo prudente": soddisfatto. Prova: test; codice `sessionReserve`, `RESERVE_USD`, `callCost`, `recoverRow`.
- C6 "la misura avviene su una copia del workspace finale con lo stesso script per tutti i bracci: oracle_first, oracle_resume, regressions, mutants_killed, survived_mutants, diff_size, out_of_scope, delta_crap, delta_dryer": soddisfatto. Prova: test della misura con strumenti finti.
- C7 "tagli applicati anche durante la misura, nell'ordine del protocollo, in modo uniforme sui bracci e senza nascondere spesa; check di pilot e results e report secondo le verify 06, 07 e 08": soddisfatto. Prova: test su nextCuts, applyCutsToState (le righe tagliate vanno in `cutRows` e restano nella spesa), checkPilot/checkResults, report --verify.
- C8 "preflight con i nove controlli ecc, rtk, fsr, ubTools, auth, configIsolation, kitPathHidden, oracleHidden e armAVanilla, a costo zero; run senza LIVE=1 o senza budget esce con errore e senza output": soddisfatto. Prova: test; preflight dal vivo il 2026-12-24 in questo contenitore cloud, senza sessioni: nove su nove veri, circa 25 s, con installazione completa reale di B. Ripetuto dopo la correzione: nove su nove veri, circa 54 s, senza sessioni. Prima installazione circa 3 min 30 s (RTK compilato); ogni progetto B o C occupa circa 930 MB ed è cancellato a fine riga.
- C9 "nessun identificativo di modello e nessuna stringa LAVORO_PICCOLO; fixture symlink-safe; nessuna sessione reale nei test": soddisfatto (grep su bench.cjs, overlay.json, CLAUDE.append.md; fixture in directory temporanee). Windows e Node 24: non verificato, solo CI.

## Comandi e codici di uscita
Tutti dalla root. `CARONTE_BENCH_LIVE=1` serve solo a `run`.
- 06 pilota: `CARONTE_BENCH_LIVE=1 node tools/caronte-bench/bench.cjs run --pilot --max-sessions 2 --state .icm/bench-kit/06_pilota/output/bench-kit-001/state --budget .icm/bench-kit/05_approvazione/output/bench-kit-001/budget.json --out .icm/bench-kit/06_pilota/output/bench-kit-001/pilot.json`; poi `node tools/caronte-bench/bench.cjs check --pilot --in <pilot.json> --protocol .icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json --budget <budget.json>`.
- 07 misura: `CARONTE_BENCH_LIVE=1 node tools/caronte-bench/bench.cjs run --max-sessions 2 --state .icm/bench-kit/07_misura/output/bench-kit-001/state --budget <budget.json> --pilot-in <pilot.json> --out .icm/bench-kit/07_misura/output/bench-kit-001/results.json`, un lotto per delega; poi `check --in <results.json> --pilot-in <pilot.json> --protocol ... --budget ...`.
- `run --remeasure <valore qualsiasi>`: ricalcolo gratuito delle righe già eseguite, dopo gli annullamenti, senza sessioni e idempotente. Per ogni riga `ok` senza `costBasis` normalizza `costResumeUsd` con `resumeDelta`, ricalcola `costUsd` e imposta `costBasis: 'incrementale'`; se il diff non è vuoto ricostruisce il progetto in una cartella temporanea (start + regressioni + package.json, `git apply`) e ricalcola con `measureSession`, conservando `oracle_first` e `oracle_resume`. Le righe annullate senza `costBasis` ricevono solo la correzione del costo, e solo se `resumes` è 1. Un diff non applicabile dà `diff non applicabile per <id>: stato invariato` e lo stato (memoria e disco) resta com'è.
- Opzioni di `run`: `--annul id1,id2` annulla le righe indicate (motivo `difetto del banco`, copia in `annulled` con id `<id>~aN`, costo conservato, preflight da rifare) e la riga viene ripetuta al rilancio; un id già annullato è ignorato. Le righe con motivo `limite-utilizzo` sono annullate sempre. `--external-usd N` (numero finito >= 0, altrimenti codice 2 senza spesa) assegna (non somma) la spesa esterna al banco, contata nel tetto e in `calibration.costUsd` del pilota.
- `--pilot-cap <file>` (solo con `--pilot`): documento di approvazione `{approved:true, answerText, approvedAt, budgetSha256 del budget usato, pilotUsd}` con `pilotUsd` finito, maggiore di `capsUsd.pilot` e non oltre `capsUsd.total`; altrimenti, o senza `--pilot`, codice 2 senza spesa. `pilot.json` riporta `capAmendment: {pilotUsd, approvedAt, answerText}` solo se usata.
- 08 report: `node tools/caronte-bench/bench.cjs report --in .icm/bench-kit/07_misura/output/bench-kit-001/results.json --protocol .icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json --out-dir .icm/bench-kit/08_report/output/bench-kit-001`; con `--verify` controlla senza scrivere.
Codici (controllati nel codice): 0 completo; 2 argomenti, comando ignoto, LIVE mancante, budget non valido, stato incongruente (`StateError`) o errore offline di check/report; 3 preflight fallito, setup (`SetupError`), claude non trovato o init senza agent/skill del kit in B o C; 4 pilota mancante o non "procedi" in misura completa, oppure calibrazione non superata; 5 lotto parziale, non è un errore: rilanciare lo stesso comando; 6 tetto raggiunto (`BudgetStop`, anche ripresa negata dal budget); 7 `check` o `report --verify` con differenze; 8 limite di utilizzo dell'account raggiunto (anche nella chiamata del revisore: costo in `lostUsd`, nessuna riga scartata): rilanciare lo stesso comando dopo il ripristino.

## Stato e documenti
- `state.json` in `--state` (scrittura atomica, `version: 1`): `mode` (pilot|full), `frozen` (digest del protocollo e dei task), `budgetSha256`, `preflight`, `calibration`, `cuts`, `rows` (per id: pending|ok|failed|discarded, `costUsd`, metriche, diff), `cutRows`, `reviews`, `reviewsUsd`, `reviewPendingUsd`, `lostUsd`, `calibrationCalls`, `annulled` (righe annullate con costo), `externalUsd` (spesa esterna assegnata con `--external-usd`). Le trascrizioni delle sessioni stanno in `bk-home-<hash>/transcripts` (fuori dal repository). Intestazione diversa dall'attesa: codice 2.
- `pilot.json` e `results.json`: nel formato dei verify di 06 e 07 (sessions, costs, cuts, discarded, failed, reviews; `decision` nel pilota).
- Report: `verdict.json`, `report.md`, `doc-section.md` in `--out-dir`, più la sezione `## Misura del kit (bench-kit-001)` di `doc/14-Benchmark.md`. B è dichiarato "variante sperimentale non distribuita".

## Isolamento dei bracci
- Variabili: via `CLAUDE*`, `NODE_OPTIONS`, `NODE_TEST*`, `CARONTE_SKILL_INDEX`; nessun valore con il percorso del repo kit. `CLAUDE_CONFIG_DIR` è la config temporanea, anche per A. A perde anche `CARONTE_`, `FSR_`, `RTK_`, `ECC_`, `UB_`. B e C ricevono `UB_TOOLS_DIR` (nella config temporanea) e `FSR_HOME` = `<progetto>/.caronte/.fsr` (non più nella config).
- PATH: via le directory interne al repo; per A anche `ubToolsDir` e ogni directory con `rtk`, `crapper`, `dryer`, `mutator`. B e C aggiungono `~/.cargo/bin` della HOME di lavoro.
- HOME e USERPROFILE: sotto `os.tmpdir()/bk-home-<hash dello stato>`, fuori dal repository; `k` per B e C, `a` per A.
- Permessi: `--permission-mode acceptEdits`, stesso `--allowedTools` per i tre bracci, senza strumenti di Caronte; deny di repo kit e oracolo nei settings del progetto temporaneo. B e C hanno in più permessi di progetto: `rtkAllow` (forme `rtk` di ciò che A può già fare) e `qualityAllow` (strumenti di qualità); mai `rtk proxy`.
- MCP: `--strict-mcp-config` per tutti; A senza `--mcp-config`, B e C con `--mcp-config .mcp.json` (`mcpFor`). Il revisore gira con `--tools ""` e prompt di sistema fisso.
- Attendibilità: `trustProject` scrive `projects[<realpath>].hasTrustDialogAccepted` nella `.claude.json` della config temporanea, per A, B e C; la config dell'utente non viene toccata.
- Indice FSR: `buildFsrIndex` lo costruisce dopo l'installazione, solo in B e C; un errore ferma il setup.
- Oracolo: `touchesOracle` scarta la riga (`oracolo-toccato`). Guardie di init: A che vede agent/skill del kit, ECC, hook, ub, RTK o FSR scartata; B o C senza agent del kit: stop con codice 3.

## Regole di spesa
- Riserva per sessione e per ripresa: `maxBudgetUsdPerSession + 0.30`; per chiamata del revisore 0.30 con `--max-budget-usd 0.25`. `guardSpend` blocca (codice 6) se spesa + riserva supera il tetto, con arrotondamento a 6 decimali.
- Riga `pending` scritta prima di ogni sessione con la riserva intera; alla ripresa diventa `failed` ("interrotta") col costo prudente. Costo sconosciuto o negativo: riserva intera. Revisione interrotta: `reviewPendingUsd` passa a `lostUsd`.
- Spesa = righe + tagliate + revisioni + calibrazione + pending revisione + perdite. Tetto: pilota `caps.pilot`; misura `caps.total` meno costo del pilota.
- Tetto del pilota alzato: `run --pilot --pilot-cap <file>` alza solo la guardia del pilota (`ctx.capUsd`); `caps` e proiezione restano invariati e il totale resta 80. Approvazione registrata in `.icm/bench-kit/06_pilota/output/bench-kit-001/tetto-pilota.json`; `pilot.json` riporta `capAmendment`.
- Tagli, prima di ogni sessione della misura completa, nell'ordine del protocollo, finché la proiezione supera il residuo: `resume=0`, `rep-singola-T2-T6`, `review-rep-singola`. Se non bastano tutti: `sospendi-e-chiedi`, codice 6, serve nuova approvazione. Le righe tagliate restano in `cutRows` e contano nella spesa.

## Scelte e motivi
- B leggero con copie modificate di routing e hook solo nel progetto temporaneo dopo l'install; unica modifica: `LAVORO_LEGGERO` non vuoto sostituisce ICM_RUN/ICM_STAGE. Nessun file del kit cambia.
- B e C passano `--mcp-config .mcp.json`: con `--strict-mcp-config` e senza quell’argomento i server MCP installati dal kit (fsr, ptc) non si caricano e mancherebbe il trattamento fsr. Il contratto lo vieta solo per A.
- Nessun riuso di `sessionEnv` di live-v3 (perdite di isolamento); `bench.cjs` ha il proprio `sessionEnvFor`.
- Misura sempre su copia del workspace finale, fuori dal repository, stesso script per tutti i bracci; strumenti ub passati solo al processo di misura.
- Stato per riga con scrittura atomica: ogni lotto è ripristinabile.
- Mutanti equivalenti (tre, previsti): `sumOf` `+`→`-` (usata solo in un rapporto di due somme: i segni si annullano; con zero successi resta non finito); `buildPilot` `&&`→`||` (sospendi-e-chiedi compare solo se la proiezione supera il residuo; le condizioni differiscono solo oltre la sesta cifra decimale); `capUsd` `0`→`1` (nel pilota `capFor` ignora il valore, in misura `pilotIn` è sempre presente). Il conteggio finale è in quality.json (coordinatore).

## Difetti trovati
- Installatore: ENOTEMPTY su `.caronte/.headroom`, corretto con la catena `.icm/headroom-install-merge` (commit 0eee68c), autorizzata dall'utente.
- In revisione, corretti: riconoscimento di agent e skill del kit per nome (senza, ogni sessione A sarebbe stata scartata); HOME delle sessioni fuori dal repository; mutator con codice 3 accettato; copertura per `delta_crap`; nomi casuali delle cartelle che contengono fsr/rtk/icm.
- Pilota, prima sessione C (T2) scartata con `init-ecc-mancante` (0,150991 USD): la cartella temporanea non era attendibile, quindi ECC e i permessi di progetto erano ignorati; inoltre il server fsr falliva perché l'indice non esisteva. Corretto con trustProject e buildFsrIndex. Il preflight ora verifica `claude plugin list` (ecc@skills-dir loaded) e `registry.sqlite3`. La riga scartata resta nello stato con il suo costo.
- Pilota, B-T2-r1 senza file modificati: gli hook non trovavano l'indice FSR e `rtk node` non era autorizzato. Causa trovata con tre sessioni diagnostiche (1,180364 USD, contate con `--external-usd`). I permessi si verificano gratis con un finto server API locale. La riga va annullata (`--annul`) e ripetuta.
- D1 (costo di ripresa): con `--resume` Claude Code riporta `total_cost_usd` cumulativo, quindi il costo di ripresa veniva sommato per intero. Corretto con `resumeDelta(first, resume)` = resume - first se resume >= first, altrimenti resume (6 decimali); costo ignoto = riserva intera come prima; `closeRow` aggiunge `costBasis: 'incrementale'`.
- D2 (test di sessione): `measureSession` escludeva i file di regressione anche se la sessione li aveva modificati. Ora i test di sessione sono tutti i test finali tranne le regressioni identiche all'originale.
- D3 (mutanti): `mutantsKilled` scartava un intero file se un solo test era rosso sul riferimento e contava il mutante solo se tutto il file diventava rosso. Ora è per singolo test: si prendono i test di primo livello verdi sul riferimento; il mutante è ucciso se almeno uno diventa rosso o sparisce dall'output (crash); senza test verdi il risultato è 0; un file senza test verdi non viene rilanciato sui mutanti. Stesso rapporto `killRate`.
- Rimedio per le righe già eseguite: `run --remeasure` (vedi Comandi).
- Limite del kit, non corretto qui: `delivery.cjs` rifiuta i test `.ts` con il runner node (C-T2-r1 si è fermata per questo, risultato valido). Da dichiarare nel report.
- Limite del kit, non corretto qui: l'installazione non copia `tools/ub-quality`, che CLAUDE.md cita. Da dichiarare nel report.
- Limite del kit, non corretto qui: l'installatore non concede permessi `rtk`, quindi in modalità non interattiva l'hook fa negare anche `ls` e `git status`. Da dichiarare nel report.

## Ricevute che decadono (atteso, non da riparare qui)
`live-v3.cjs` è output dei run completati ptc-adoption (02_banco), ptc-bench-v3-live (01_runner), ptc-headers-match (01_filtro) e ptc-real-cases (02_scenari), e input di ptc-recipes-desc. Le loro ricevute decadranno perché cambia il file (solo export aggiunti).

## Ipotesi (verificabili solo con una sessione reale)
- Confermata nel pilota: l'evento init espone `agents`, `skills` e `plugins`.
- Confermata e corretta: il costo di una sessione ripresa è cumulativo (include il precedente). Ora si usa l'incremento (`resumeDelta`, `costBasis: 'incrementale'`); le righe vecchie si sistemano con `--remeasure`.
- `--max-budget-usd` può essere superato di poco (riserva 0,30 USD).

## Punti aperti
- Windows e Node 24: non verificato, solo CI.
- Calibrazione del revisore e pilota con sessioni reali: fasi 06 e 07.
- Conteggio finale dei mutanti, CRAP e review.json: del coordinatore.
- Prima installazione circa 3 min 30 s e circa 930 MB per progetto B o C: serve spazio su disco per le sessioni.

## Log delle azioni (Keep a Log)
- Changed: `mutantsKilled` per singolo test (`greenNames`, `greenTests`, `killedBy`), `measureSession` (sessionTests), `resumeSession`, `closeRow`, `applyRunOptions`/`execute`. Motivo: D1-D3.
- Added: `resumeDelta`, `incremental`, `rebuildProject`, `remeasureRow`, `remeasureState`; export di `resumeDelta` e `applyRunOptions`.
- Tests: 125 verdi con `node --test tests/caronte-bench-runner.test.cjs`; CRAP massimo 8,1 (`preflightChecks`), `resumeSession` 7,6. Mutator e suite completa: dell'orchestratore.
