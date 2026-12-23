# Fase 03_stopcheck: stopCheck attivo anche con stop_hook_active

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["03_stopcheck"]`.
- Disegno: [../input/disegno.md](../input/disegno.md), sezione 1, modifiche a policy.cjs e sezione 4, ultimo rischio.

## Obiettivo
Oggi `stopCheck` esce con `if (event.agent_id || event.stop_hook_active) return null;`. Con l'autopilota il coordinatore prosegue dopo un blocco Stop, quindi `stop_hook_active` vale true proprio nei turni da controllare. Togli `|| event.stop_hook_active`: il controllo delle scritture dirette resta attivo anche nei turni proseguiti e quando altri plugin bloccano (comportamento voluto). Con `agent_id` resta disattivo.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.claude/routing/quality-receipt.cjs` (prodotto da 02, sola lettura)
- `.claude/routing/policy.cjs` e `tests/coordinator-stop.test.cjs` (anche output)

`.claude/hooks/coordinator-stop.cjs` NON è input di questa fase perché lo modifica 05. Leggilo pure, ma non modificarlo.

## Output (uniche scritture ammesse)
Worker, `ecc-tdd-guide`, Sonnet 5.5 medium, test prima del codice:
- `.claude/routing/policy.cjs`: solo `stopCheck` e le funzioni che servono a tenerne il CRAP<10.
- `tests/coordinator-stop.test.cjs`: le righe ~39-48, che oggi si aspettano `null` con `stop_hook_active:true`, si adeguano al nuovo comportamento. Aggiungi un caso con `agent_id` più `stop_hook_active` che resta `null`. Nessun test esistente viene rimosso senza motivo nell'handoff.

Orchestratore:
- `.icm/autopilota/03_stopcheck/output/quality.json`, `review.json`
- `.icm/autopilota/03_stopcheck/output/autopilota-001/handoff.md`

## Effetto noto sulla suite completa
Toccare `policy.cjs` fa fallire `tests/ptc-v3-install.test.cjs`, che confronta con c6d3983. Il rosso è atteso fino a 07_kit e va dichiarato nell'handoff. Non correggerlo qui: quel test appartiene a 07.

## Test mirati
`node --test tests/coordinator-stop.test.cjs`

## Procedura di qualità (orchestratore, dopo la revisione del diff; comandi dalla root)
Le forme esatte delle CLI e dei campi sono quelle fissate da `piano.json`. Dove differiscono da quanto scritto qui, vale il piano.
1. Prerequisito: crapper e mutator installati in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`). `node tools/ub-quality/ub-quality.cjs --check` dice cosa manca. Se mancano i tool, il controllo di qualità resta aperto e la fase non si chiude.
2. Revisione: il coordinatore legge il diff dei file della fase, test compresi, poi registra `node .claude/routing/quality-receipt.cjs review .icm/autopilota/03_stopcheck <file della fase>`. Il comando produce `output/review.json` con commit base, diff e sha256 dei file.
3. Ricevuta: in Bash `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota/03_stopcheck/output/quality.json --test-command "<testCommand del piano>" <file di codice della fase>`. In PowerShell imposta prima `$env:NODE_OPTIONS`. Il mutator è limitato ai file di codice della fase.
4. Ogni mutante sopravvissuto nel codice toccato si elimina con un test (si torna al worker) oppure si motiva come equivalente in `review.json`, nel formato del piano. Una funzione toccata con CRAP>=10 si rifattorizza: si torna al worker, la soglia non si abbassa.
5. `node .claude/routing/icm.cjs check .icm/autopilota/run.json 03_stopcheck`.

Il worker esegue solo i test mirati del piano. Non lancia la suite completa né i tool di qualità, e non scrive `quality.json`/`review.json`.

## Verifica (manifest)
`node -e` dalla root:
1. fallisce se `policy.cjs` contiene ancora `|| event.stop_hook_active`;
2. poi esegue `node .claude/routing/quality-receipt.cjs check .icm/autopilota/03_stopcheck --tests tests/coordinator-stop.test.cjs`.

## Criterio di arresto
Test mirato verde e solo i due file modificati. Se serve altro, rispondi BLOCCATO.
