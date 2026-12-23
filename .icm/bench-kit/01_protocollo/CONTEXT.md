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
- `arms`: chiavi esattamente `A`, `B`, `C`; ognuna `{install, procedure}`, stringhe non vuote. Nessun braccio contiene `allowedTools`, `permissionMode`, `model`, `maxBudgetUsdPerSession` o `env`: la sessione è identica tra i bracci.
  - A: Claude Code da solo, config temporanea vuota, nessun agent del kit, nessuna ECC.
  - B: Caronte leggero. Install CLI `node install.cjs <tmp> --ecc-full` e overlay in `tools/caronte-bench/arms/B` (vedi 04: testi più copie modificate di hook/routing solo nel progetto temporaneo, limitate all'obbligo di catena ICM per i lavori piccoli; variante sperimentale non distribuita); procedura leggera per i lavori piccoli e catena per quelli grandi.
  - C: Caronte completo, stesso install, procedura completa.
- `tasks`: T1..T8 in quest'ordine, con size T1 media, T2 piccola, T3 media, T4 media, T5 grande, T6 piccola, T7 grande, T8 grande. Ognuno ha `goal` (almeno 20 caratteri) e `bProcedure` `leggera|catena`; le piccole sono `leggera`, le grandi `catena`.
- `reps: 2`, `warmup: 1`, `maxResumes: 1`, `resumeMessage` (almeno 10 caratteri, identico per tutti i bracci).
- `session`:
  - `model: "claude-sonnet-5-5"`, `permissionMode: "acceptEdits"`, `maxBudgetUsdPerSession: 3`, `autopilot: false`, `strictMcpConfig: true`.
  - `allowedTools`: una lista unica per tutti i bracci, con almeno `Bash(node ...)` (regex `^Bash\(node[ :]`) e i comandi di test necessari, perché in acceptEdits le sessioni headless altrimenti non eseguono i test.
  - `denyPaths` contiene `${KIT_REPO}` e `${ORACLE_DIR}`.
  - `configIsolation: {sameForAllArms:true, claudeConfigDir:"temp", kitPathInEnv:false}`.
  - `initGuard`: `A.forbid` e `B.require`/`C.require` contengono ciascuno `kit-agents` ed `ecc`; `onViolation: "scarta"`.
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
  - `bootstrap: {pairedBy:"task", ci:0.95, iterations:<intero >=2000>, seed:<intero>}`.
- `power: {effectivePairs:8, mde:{successPp:[30,35], reviewPoints:1.5, costPerSuccessPct:[35,40], mutantsPp:20}}`. Va scritto nell'handoff: con 8 coppie si vedono solo effetti grandi.
- `budget`:
  - `estimatesUsd: {measurement:[29,99], reviews:[6,10], pilot:[5,10], total:[40,119]}`; il totale deve essere la somma esatta delle tre voci.
  - `capsUsd: {pilot:10, total:80, totalIncludesPilot:true}`, `perSessionUsd: 3`, `sessions: {measured:48, warmup:1}`.
  - `cuts: ["resume=0","rep-singola-T2-T6","review-rep-singola","sospendi-e-chiedi"]`, applicati in quest'ordine.
- `pilot: {tasks:[<2 id distinti>], arms:["A","B","C"], warmup:1, calibrationFirst:true}`.
- `frozen: {algorithm:"sha256", items:["protocol","tasks","oracles"]}`.
- `report.mustList` contiene `righe-scartate` e `sessioni-fallite`.
- `approval: {question, lowerAllowed:true, higherAllowed:false}`. `question` è identica, carattere per carattere, al campo `human` di 05_approvazione nel manifest:
  > Approvi l'esecuzione del benchmark bench-kit-001 (bracci A, B e C su 8 lavori TypeScript, sessioni eseguite da Claude con addebito reale)? Costo stimato: 40-119 USD. Tetti proposti: 10 USD per il pilota e 80 USD in tutto, pilota compreso; la misura si ferma al raggiungimento del tetto e i tagli seguono l'ordine del protocollo. Puoi approvare tetti più bassi, non più alti. Rispondi «sì» per i tetti proposti, «sì» con i tuoi tetti (pilota e totale in USD), oppure «no».

## Correzioni al disegno da recepire
- La stima della misura per 48 sessioni è 29-99 USD (non 29-75), quindi il totale è circa 40-119 USD. I tetti restano 10 USD per il pilota e 80 USD in totale, pilota compreso; se la proiezione li supera si applicano i tagli nell'ordine dato.
- La calibrazione del revisore costa: si sviluppa in 03 con stub e si esegue solo in 06, dopo l'approvazione.
- L'isolamento degli oracoli è a strati (prima linea); lo scarto dal transcript è solo la seconda linea.
- I permessi sono identici tra i bracci e fissati qui.

## Verify
`node -e <script>`: controlla lo schema sopra e l'esistenza dell'handoff. Fallisce al primo campo difforme e stampa quale.

## Qualità
Fase senza codice: i tool di qualità non si applicano (dati di configurazione senza logica).

## Arresto
Verify verde. Se un vincolo è incompatibile con un altro, decisione-opus restituisce BLOCCATO indicando quale vincolo, invece di allentarlo.
