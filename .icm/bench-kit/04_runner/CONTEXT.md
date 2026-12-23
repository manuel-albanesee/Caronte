# 04_runner — runner delle sessioni con bracci isolati

ROUTING: sviluppo · profilo implementazione-sonnet (Sonnet 5.5, effort medium). CAPABILITY: write sui soli output elencati.

## Obiettivo
Eseguire le sessioni A/B/C su progetti temporanei isolati, a lotti ripristinabili, rispettando budget e tetti approvati. Produrre risultati verificabili, calcolare il report e il verdetto e scrivere la sezione di documentazione. In questa fase non parte alcuna sessione a pagamento.

## Input
- protocol.json di 01, `.icm/bench-kit/input/disegno.md`
- `tools/caronte-bench/tasks.cjs`, `quality.cjs`, `review.cjs`, `verdict.cjs`
- `install.cjs` (CLI `node install.cjs <tmp> --ecc-full` per B e C: `defaultInstall` di live-v3 passa manageEcc false, quindi non installa ECC né FSR)
- `tests/ptc-bench-v3-live.test.cjs` (deve restare verde)
- prerequisiti ub-quality e quality-receipt

## Output
- `tools/caronte-bench/bench.cjs`
- `tools/caronte-bench/arms/B/CLAUDE.append.md`, `tools/caronte-bench/arms/B/overlay.json`
- `tools/ptc-bench/live-v3.cjs`: **solo export aggiuntivi**, nessun cambio di comportamento
- `tests/caronte-bench-runner.test.cjs`
- `.icm/bench-kit/04_runner/output/quality.json`, `review.json`, `output/bench-kit-001/handoff.md`

## live-v3.cjs (verificato nel codice)
Gli export attuali sono 11: planLive, promptFor, claudeArgs, parseLiveStream, classifyPtc, checkInit, scoreAnswer, sessionEnv, checkResults, summaryLines, runLive. Questa fase aggiunge all'export i 6 che esistono solo internamente: `runProcess`, `spawnPlan`, `usageFields`, `setupProject`, `installEnv`, `atomicWrite`. È l'unica fase che scrive live-v3.cjs.

Effetto collaterale da riportare nell'handoff: live-v3.cjs è output dei run completati ptc-adoption (02_banco), ptc-bench-v3-live (01_runner), ptc-headers-match (01_filtro) e ptc-real-cases (02_scenari), ed è input di ptc-recipes-desc. Le loro ricevute decadranno: è atteso e non va "riparato" in questa fase.

Non riusare `sessionEnv` di live-v3 così com'è. Cancella CLAUDE_CONFIG_DIR, quindi la sessione usa la config reale dell'utente, e imposta CARONTE_SKILL_INDEX/FSR_HOME con un percorso del repo kit. Sono due perdite di isolamento.

## API di bench.cjs (controllata dal verify)
- `planSessions(P)`: 49 sessioni, cioè 1 warm-up più 48 = 3 bracci × 8 lavori × rep [1,2]. Ognuna ha `{id, arm, task, rep, warmup}` e l'ordine è randomizzato con seed del protocollo.
- `sessionEnvFor(arm, {repo, project, config, oracleDir})`: `CLAUDE_CONFIG_DIR` è la config temporanea per ogni braccio, A compreso; nessun valore contiene il percorso del repo kit (confronto senza distinzione di maiuscole).
- `claudeArgsFor(arm, task, P, {prompt})`: `--model P.session.model`, `--permission-mode acceptEdits`, `--max-budget-usd "3"`, `--strict-mcp-config` e `--allowedTools` come un'unica stringa identica per A, B e C. Le deny di `${KIT_REPO}` e `${ORACLE_DIR}` vanno nei settings del progetto temporaneo.
- `touchesOracle(streamEvents, oracleDir)`: vero se un tool_use (Read, Grep, Glob, Bash, ...) cita un percorso dentro oracleDir. È la seconda linea: la riga si scarta.
- `budgetAllows({spentUsd, capUsd, perSessionUsd})`: falso se spent + perSession supera cap (78/80/3 → falso, 70/80/3 → vero).
- CLI:
  - `run --max-sessions N --state <dir> --out <file> --budget <budget.json> [--pilot] [--pilot-in <pilot.json>]`. Prima di ogni altra azione esce con codice non zero e senza scrivere se `CARONTE_BENCH_LIVE` non vale `1` o se il budget approvato manca o non è valido. Va controllato prima di risolvere l'eseguibile; `CARONTE_BENCH_CLAUDE` serve a sostituirlo nei test. È ripristinabile: lo stato in `--state` permette di riprendere i lotti e la scrittura è atomica.
  - `check --in <file> --protocol <p> --budget <b> [--pilot] [--pilot-in <p>]`: valida il file risultati e torna non zero se è incoerente.
  - `report --in <results> --protocol <p> --out-dir <dir> [--verify]`: scrive report.md, verdict.json e doc-section.md e aggiorna la sezione `## Misura del kit (bench-kit-001)` di doc/14-Benchmark.md; con `--verify` controlla invece di scrivere.
  - Formati di pilot.json, results.json, verdict.json e doc-section.md: quelli richiesti dai verify di 06, 07 e 08 (leggi quei contratti).
- Preflight (in pilot.json): `ecc`, `rtk`, `fsr`, `ubTools`, `auth`, `configIsolation`, `kitPathHidden`, `oracleHidden`.
- `applyOverlay(projectDir, overlay)`: vedi Braccio B.
- Le guardie di init escludono la riga se A vede agent del kit o ECC, oppure se B o C non li vedono.

## Braccio B (variante sperimentale non distribuita)
`policy.cjs checkRouting` impone ICM_RUN e ICM_STAGE a ogni delega di scrittura (motivo `icm_gate`) e l'hook `validate-agent-brief.cjs` accetta in INPUT solo le chiavi note; `policy.json` non ha un'impostazione per allentarlo. Un overlay di soli testi porterebbe quasi certamente a BLOCCATO, quindi, come nel disegno, B usa copie modificate di hook o file di routing **solo dentro il progetto temporaneo del braccio B**, dopo l'install.
- `arms/B/CLAUDE.append.md`: procedura leggera per i lavori piccoli, catena ICM per quelli grandi.
- `arms/B/overlay.json`: `{"arm":"B","distributed":false,"experimental":true,"scope":"icm-chain-small-work","files":[{"path","reason","edits":[{"find","replace"}]}]}`.
  - da 1 a 4 file; `path` relativo al progetto temporaneo, solo `.claude/routing/*.cjs` o `.claude/hooks/*.cjs`, niente percorsi assoluti o `..`; `reason` di almeno 30 caratteri; ogni `find` compare una sola volta nella copia installata.
  - file attesi: `.claude/routing/policy.cjs` e `.claude/hooks/validate-agent-brief.cjs` (che deve accettare la nuova chiave `LAVORO_PICCOLO`).
- Unica modifica ammessa, limitata all'obbligo di catena ICM per i lavori piccoli: una delega di scrittura senza ICM_RUN/ICM_STAGE è accettata solo se INPUT contiene una riga `LAVORO_PICCOLO: <motivo>` non vuota. Tutte le altre protezioni restano identiche al kit: ICM_SKIP vietato, ROUTING obbligatorio, specialista richiesto al posto di general-purpose, tetto di modello per classe, RTK, GateGuard, FSR.
- `bench.cjs` esporta `applyOverlay(projectDir, overlay)`: applica gli edits alle copie nel progetto temporaneo e ritorna l'elenco dei percorsi relativi cambiati; il setup del braccio B lo chiama dopo l'install. Non scrive mai fuori da `projectDir`.
- I file distribuiti del kit (`.claude/**`, `tools/ptc-local/**`, `install.cjs`) non cambiano. B è una variante sperimentale non distribuita: nessun suo file entra nel kit e il report lo dichiara.
- `tests/caronte-bench-runner.test.cjs` copre `applyOverlay` (schema, `find` assente o ripetuto, percorsi fuori ammessi) e la conservazione delle protezioni sopra.
- BLOCCATO solo se B leggero non si ottiene restando entro questo limite: indica la protezione che lo impedisce.

## Verify
- `quality-receipt.cjs check .icm/bench-kit/04_runner --tests tests/caronte-bench-runner.test.cjs tests/ptc-bench-v3-live.test.cjs`.
- Braccio B: schema di overlay.json; copia dei file `.claude` tracciati in una directory temporanea, `applyOverlay` e confronto sha256: i file cambiati sono esattamente quelli di overlay.json e i file distribuiti del kit restano identici.
- Braccio B, test differenziale di `checkRouting` (kit e copia B, env vuoto): nel kit `LAVORO_PICCOLO` dà `icm_gate`; in B senza ICM e senza marcatore, con marcatore vuoto o con ICM_SKIP dà `icm_gate`; con marcatore B dà lo stesso esito del kit con ICM_RUN/ICM_STAGE anche per general-purpose, ROUTING mancante, decisione-opus in classe meccanica e un lettore.
- `git status` dei file distribuiti del kit (`.claude`, `tools/ptc-local`, `install.cjs`): nessuna modifica, salvo i file scritti dalla fase (output di 04 nel manifest). Il coordinatore registra in Git i run precedenti (per esempio autopilota-001) prima del check.
- I 17 export di live-v3.
- Le asserzioni sull'API sopra, in una directory temporanea.
- `run` rifiutato senza LIVE e senza budget.
- Esistenza dei file di B.
- `node --test tests/caronte-bench-runner.test.cjs tests/ptc-bench-v3-live.test.cjs`.

I test non lanciano Claude: usano uno stub tramite `CARONTE_BENCH_CLAUDE` (uno script node che emette stream-json).
## Prerequisiti (autopilota-001)
`.claude/routing/quality-receipt.cjs` e l'opzione `--receipt` di `tools/ub-quality/ub-quality.cjs` non esistono ancora: li crea il run autopilota-001, che deve chiudersi prima. Finché mancano, il gate di questa fase resta non pronto (input assente) e il verify fallisce con "prerequisito di autopilota-001 assente".

## Qualità (ub-mode, obbligatoria prima del check)
1. Worker: TDD, eseguendo solo i test mirati della fase.
2. Orchestratore: legge il diff dei file della fase, poi esegue `node .claude/routing/quality-receipt.cjs review <dir-fase> <file...>`.
3. Orchestratore: esegue `node tools/ub-quality/ub-quality.cjs --run --receipt` sui soli file di codice della fase, con i test mirati come test command, `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` per il mutator, CRAP<10 e sopravvissuti uccisi oppure motivati come equivalenti nell'handoff.
4. Il verify esegue per primo `node .claude/routing/quality-receipt.cjs check .icm/bench-kit/04_runner --tests tests/caronte-bench-runner.test.cjs tests/ptc-bench-v3-live.test.cjs` (CLI di autopilota-001: `check <dir-fase> --tests <file...>`, con i test mirati della fase, che devono coincidere con quelli del testCommand di quality.json) e poi le asserzioni specifiche della fase.
I test devono funzionare con root su symlink: fixture in directory temporanee e `cpSync(..., {dereference:true})`.
Requisiti CI (ubuntu e windows, Node 22 e 24): niente rete, niente sessioni Claude, percorsi con `path.join`.

Nota (risolta): il controllo statico dell'autopilota accetta un verify `node -e` che esegue `quality-receipt.cjs check` sulla directory della fase. Il verify di questa fase è un wrapper di questo tipo: invoca la ricevuta con `--tests` e poi aggiunge le asserzioni della fase.

## Arresto
Verify verde con ricevuta valida, oppure BLOCCATO per il braccio B solo nel caso indicato sopra.
