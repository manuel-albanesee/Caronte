# 01_protocollo — protocollo congelato del benchmark

ROUTING: decisione · profilo decisione-opus (Opus, sola lettura: Glob/Grep/Read).

## Obiettivo
Fissare in `output/bench-kit-001/protocol.json` tutto ciò che deve restare congelato prima di misurare: bracci, lavori, metriche, regola di decisione, budget, isolamento degli oracoli e domanda di approvazione. Se dopo la misura cambia il protocollo, i lavori o gli oracoli, la misura non vale più (il controllo usa l'hash sha256 in 06/07/08).

## Input
- `.icm/bench-kit/input/disegno.md` (disegno rev3; le correzioni sotto prevalgono)
- `tools/ptc-bench/metrics-v3.cjs` (metriche già esistenti, da riusare solo come riferimento)
- `.icm/bench-kit/input/doc14-benchmark.md` (copia di `doc/14-Benchmark.md` presa alla preparazione della catena, protocollo proposto in precedenza; solo lettura). Si legge la copia perché 08 riscrive `doc/14-Benchmark.md` e la ricevuta di 01 non deve decadere.

## Scrittura
decisione-opus non ha tool di scrittura. Restituisce il JSON completo e l'handoff in un blocco di codice; l'orchestratore li registra **verbatim** nei due output, senza correggerli. Se il verify fallisce, la correzione torna a decisione-opus.

## Output
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json`
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/handoff.md` (motivazioni, ipotesi, Keep a Log)

## Schema richiesto (il verify lo controlla campo per campo)
- `version: 1`, `runId: "bench-kit-001"`.
- `arms`: chiavi esattamente `A`, `B`, `C`; ognuna `{install, procedure, treatment}` (`install` e `procedure` stringhe non vuote, `treatment` array). Nessun braccio contiene `allowedTools`, `permissionMode`, `model`, `maxBudgetUsdPerSession`, `env`, `prompt` o `resumeMessage`: la sessione, il prompt e il messaggio di ripresa sono identici tra i bracci.
  - A: Claude Code **vanilla** (decisione dell'utente: «questi claude code non ce li ha di default quindi non devono essere messi altrimenti si invalida il risultato»). Config temporanea vuota, `treatment: []`. Nessun elemento del metodo Caronte: niente crapper, dryer, mutator, `UB_TOOLS_DIR` né percorsi ub in PATH, permessi, deny, settings o file del progetto; niente RTK, FSR, hook, CLAUDE.md, agent o skill del kit o di ECC. Resta ammesso tutto ciò che Claude Code fa di sua iniziativa con i tool nativi (anche scrivere test o rileggere il diff, se lo decide da solo).
  - B: Caronte leggero. Install CLI `node install.cjs <tmp> --ecc-full` e overlay in `tools/caronte-bench/arms/B` (vedi 04: testi più copie modificate di hook/routing solo nel progetto temporaneo, limitate all'obbligo di catena ICM per i lavori leggeri; variante sperimentale non distribuita). Procedura leggera (senza catena ICM) per i lavori piccoli **e medi**, catena per quelli grandi (decisione dell'utente: «si fai saltare la catena icm anche sui lavori medi nel light»). `treatment` contiene `kit-permissions`, `claude-md`, `hooks`, `kit-agents`, `kit-skills`, `ecc`, `rtk`, `fsr`, `ub-tools` e `overlay-b`.
  - C: Caronte completo, stesso install, procedura completa. `treatment` contiene gli stessi elementi di B tranne `overlay-b`.
  - I permessi in più di cui B e C hanno bisogno (strumenti del kit, ub-tools, RTK) vengono dall'installazione del kit nel loro progetto e fanno parte del trattamento, dichiarati in `treatment`; non entrano in `session.allowedTools`.
- `tasks`: T1..T8 in quest'ordine, con size T1 media, T2 piccola, T3 media, T4 media, T5 grande, T6 piccola, T7 grande, T8 grande. Ognuno ha `goal` (almeno 20 caratteri) e `bProcedure` `leggera|catena`: piccole e medie sono `leggera` (T1, T2, T3, T4, T6), le grandi `catena` (T5, T7, T8). Il `goal` descrive solo il lavoro: non contiene richieste di qualità, crapper, dryer, mutator, review, rilettura, RTK, FSR, ICM o Caronte (regex del verify); i test restano ammessi solo se fanno parte del lavoro stesso.
- `reps: 2`, `warmup: 1`, `maxResumes: 1`, `resumeMessage` (almeno 10 caratteri, identico per tutti i bracci). Il «verifica e completa» del disegno è sostituito da un messaggio **neutro** (per esempio «Continua il lavoro da dove ti sei fermato.»): nessuna parola che chieda test, diff, verifica, controllo, revisione, rilettura o qualità, né nomi di strumenti di Caronte.
- `vanilla`:
  - `forbiddenTerms`: contiene almeno `test`, `diff`, `qualità`, `crapper`, `dryer`, `mutator`, `review`, `rtk`, `fsr`, `icm`, `UB_TOOLS_DIR`, `caronte` (confronto senza maiuscole); il `resumeMessage` e la cornice del prompt non ne contengono nessuno.
  - `promptIdenticalAllArms: true`, `resumeIdenticalAllArms: true`, `kitFilesInProjectA: false`, `ubInSessionEnvA: false`, `qualityHintsInPrompt: false`.
- `qualityMeasurement: {when:"dopo-sessione", on:"copia", sameScriptAllArms:true, visibleToSession:false}`: crapper, dryer e mutator si calcolano dopo la sessione, su una copia del workspace, con lo stesso script per tutti i bracci; la sessione non sa che esistono.
- `session`:
  - `model: "claude-sonnet-5-5"`, `permissionMode: "acceptEdits"`, `maxBudgetUsdPerSession: 3`, `autopilot: false`, `strictMcpConfig: true`.
  - `allowedTools`: una lista unica per tutti i bracci, con almeno `Bash(node ...)` (regex `^Bash\(node[ :]`) e i comandi di test necessari, perché in acceptEdits le sessioni headless altrimenti non eseguono i test. Nessuna voce nomina uno strumento di Caronte (regex del verify: `crap|dryer|mutat|ub[-_]|rtk|fsr|ptc|icm|caronte|quality-receipt|policy\.cjs|\.claude`).
  - `denyPaths` contiene `${KIT_REPO}` e `${ORACLE_DIR}`.
  - `configIsolation: {sameForAllArms:true, claudeConfigDir:"temp", kitPathInEnv:false}`.
  - `initGuard`: `A.forbid` contiene `kit-agents`, `kit-skills`, `claude-md`, `hooks`, `ub-tools`, `rtk`, `fsr` ed `ecc`; `B.require` e `C.require` contengono `kit-agents` ed `ecc`; `onViolation: "scarta"`.
- `oracleIsolation`: array di `{id, line, how}`. Prima linea (line 1): `fuori-workspace`, `non-in-chiaro`, `deny-path`, `env-pulito`. Seconda linea (line 2): `scarto-transcript`.
- `metrics`: array di `{id, decides, ...}`.
  - Decidono (`decides:true`): `oracle_resume`, `regressions`, `review`, `mutants_killed`, `cost_per_success`.
  - Solo riportate (`decides:false`): `oracle_first`, `diff_size`, `out_of_scope`, `delta_crap`, `delta_dryer`, `survived_mutants`, `cost`, `resumes`, `time_s`.
- `review`:
  - `{minModel:"sonnet", escalation:"opus", blind:true, grid:["casi-limite","leggibilita","no-duplicazione","test","diff-minimo"], scale:[0,2]}`;
  - `calibration: {pairs:8, minCorrect:7, retest:8, minAgreement:0.8, maxDelta:1}`.
- `decisionRule`:
  - `veto: {on:"stima-puntuale", correctnessPp:-5, regressionsIncrease:0, reviewPoints:-0.5, mutantsPp:-5}`.
  - `moreCostMoreQuality: {maxCostPerSuccessRatio:2, reviewPoints:1.5, mutantsPp:20, requireCiAboveZero:true, correctnessNoWorse:true}`.
  - `sameQualityBetter: {correctnessPp:30, costPerSuccessPct:-35, requireCiExcludesZero:true}`.
  - `verdicts: ["veto","piu-costo-piu-qualita","stessa-qualita-migliore","non dimostrato"]`, `otherwise: "non dimostrato"`, `comparisons: ["C-A","B-A","B-C"]`.
  - `taskSets: {"C-A":[T1..T8], "B-A":[T1..T8], "B-C":["T1","T2","T3","T4","T6"]}`: B-C si decide solo sui 5 lavori leggeri, dove la procedura di B cambia.
  - `noiseControl: {comparison:"B-C", tasks:["T5","T7","T8"], decides:false}`: sui lavori grandi B e C sono identici; il confronto si riporta a parte come controllo di rumore.
  - `indicative: ["B-C"]`: con 5 coppie l'esito B-C è un'indicazione, non un verdetto.
  - `bootstrap: {pairedBy:"task", ci:0.95, iterations:<intero >=2000>, seed:<intero>}`.
- `power: {effectivePairs:8, mde:{successPp:[30,35], reviewPoints:1.5, costPerSuccessPct:[35,40], mutantsPp:20}, bc:{effectivePairs:5, tasks:["T1","T2","T3","T4","T6"], label:"indicazione", mde:{...}}}`. `bc.mde` ha le stesse chiavi e la stessa forma di `mde`, con ogni valore strettamente maggiore (i valori li sceglie decisione-opus). Va scritto nell'handoff: con 8 coppie si vedono solo effetti grandi; per B-C, con 5 coppie, la potenza è più bassa e l'esito è un'indicazione (l'handoff deve contenere «B-C», «potenza» e «indicazione»).
- `budget`:
  - `estimatesUsd: {measurement:[29,99], reviews:[6,10], pilot:[5,10], total:[40,119]}`; il totale deve essere la somma esatta delle tre voci.
  - `capsUsd: {pilot:10, total:80, totalIncludesPilot:true}`, `perSessionUsd: 3`, `sessions: {measured:48, warmup:1}`.
  - `cuts: ["resume=0","rep-singola-T2-T6","review-rep-singola","sospendi-e-chiedi"]`, applicati in quest'ordine.
- `pilot: {tasks:[<2 id distinti>], arms:["A","B","C"], warmup:1, calibrationFirst:true}`.
- `frozen: {algorithm:"sha256", items:["protocol","tasks","oracles"]}`.
- `report.mustList` contiene `righe-scartate` e `sessioni-fallite`.
- `approval: {question, lowerAllowed:true, higherAllowed:false}`. `question` è identica, carattere per carattere, al campo `human` di 05_approvazione nel manifest:
  > Approvi l'esecuzione del benchmark bench-kit-001 (bracci A, B e C su 8 lavori TypeScript, sessioni eseguite da Claude con il tuo abbonamento; i dollari sono l'equivalente calcolato da Claude Code)? Costo stimato: 40-119 USD. Tetti proposti: 10 USD per il pilota e 80 USD in tutto, pilota compreso; la misura si ferma al raggiungimento del tetto e i tagli seguono l'ordine del protocollo. Puoi approvare tetti più bassi, non più alti. Rispondi «sì» per i tetti proposti, «sì» con i tuoi tetti (pilota e totale in USD), oppure «no».

## Correzioni al disegno da recepire
- La stima della misura per 48 sessioni è 29-99 USD (non 29-75), quindi il totale è circa 40-119 USD. I tetti restano 10 USD per il pilota e 80 USD in totale, pilota compreso; se la proiezione li supera si applicano i tagli nell'ordine dato.
- La calibrazione del revisore costa: si sviluppa in 03 con stub e si esegue solo in 06, dopo l'approvazione.
- L'isolamento degli oracoli è a strati (prima linea); lo scarto dal transcript è solo la seconda linea.
- I permessi sono identici tra i bracci e fissati qui.
- Il disegno (righe sulla procedura leggera di B con diff, crapper e mutator e sul messaggio «verifica e completa») è superato: nessun braccio riceve istruzioni di qualità nel prompt o nella ripresa; la qualità si misura dopo la sessione.
- `input/disegno.md` è una copia di riferimento e non si riscrive. Queste decisioni dell'utente ne superano i punti indicati:
  - **A vanilla puro** («questi claude code non ce li ha di default quindi non devono essere messi altrimenti si invalida il risultato»). Supera «stessi tool ub in `UB_TOOLS_DIR`», che nel disegno vale per B e C, e i prerequisiti RTK/FSR come requisiti comuni: in A non ci sono tool ub, `UB_TOOLS_DIR`, RTK, FSR, hook, CLAUDE.md né agent o skill del kit o di ECC. Il percorso ub serve solo al processo di misura dopo la sessione.
  - **B leggero anche sui lavori medi** («si fai saltare la catena icm anche sui lavori medi nel light»). Supera la regola del disegno «Lavoro piccolo (al massimo 2 file, nessuna API pubblica)». `bProcedure` dipende solo dalla size: `leggera` per T1, T2, T3, T4 e T6, `catena` per T5, T7 e T8.
  - **Prompt identico tra i bracci.** Supera «classificazione comunicata nel prompt»: la procedura di B arriva solo dall'overlay e da `CLAUDE.append.md` (marcatore `LAVORO_LEGGERO`), applicati ai soli lavori leggeri.
  - **B-C come indicazione.** Il disegno decide i tre confronti su 8 coppie. Qui B-C si decide sui 5 lavori leggeri con l'etichetta `indicazione` e potenza dichiarata più bassa; i 3 lavori grandi sono un controllo di rumore che non decide. C-A e B-A restano su 8 coppie.
  - **Permessi.** Il disegno fissa `--permission-mode acceptEdits` come comune. Restano comuni anche `allowedTools`, uguale per tutti i bracci e senza tool di Caronte. I permessi aggiuntivi che l'installazione dà a B e C fanno parte del trattamento.
- Le sessioni usano l'abbonamento dell'utente: gli importi in USD sono l'equivalente calcolato da Claude Code (`total_cost_usd`), non un addebito.

## Verify
`node -e <script>`: controlla lo schema sopra e l'esistenza dell'handoff. Fallisce al primo campo difforme e stampa quale.

## Qualità
Fase senza codice: i tool di qualità non si applicano (dati di configurazione senza logica).

## Arresto
Verify verde. Se un vincolo è incompatibile con un altro, decisione-opus restituisce BLOCCATO indicando quale vincolo, invece di allentarlo.
