# Fase 05_hook: collegamento dell'autopilota all'hook coordinator-stop

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["05_hook"]`.
- Disegno: [../input/disegno.md](../input/disegno.md), sezione 1 (coordinator-stop e algoritmo Stop).

## Obiettivo
`.claude/hooks/coordinator-stop.cjs` legge i comandi `autopilota …` su UserPromptSubmit e, su Stop, chiama l'autopilota solo se `stopCheck` non ha già bloccato. Il blocco per scrittura diretta del coordinatore ha sempre la precedenza. L'hook resta fail-open: un errore non blocca la sessione e viene riportato come motivo leggibile.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.icm/autopilota/input/disegno.md`
- `.claude/routing/quality-receipt.cjs` (02)
- `.claude/routing/autopilot.cjs` (04, sola lettura)
- `.claude/routing/policy.cjs` (03, sola lettura)
- `.claude/hooks/coordinator-stop.cjs` (anche output)
- `tests/coordinator-stop.test.cjs` (03, sola lettura)
- `tests/autopilot.test.cjs` (04, sola lettura)

## Output (uniche scritture ammesse)
Worker, `implementazione-sonnet`, Sonnet 5.5 medium, TDD:
- `.claude/hooks/coordinator-stop.cjs`
- `tests/autopilot-hook.test.cjs` (nuovo): eventi hook simulati da chiamare con `run(event, env)`, transcript in una directory temporanea, nessuna sessione Claude.

Orchestratore:
- `.icm/autopilota/05_hook/output/quality.json`, `review.json`
- `.icm/autopilota/05_hook/output/autopilota-001/handoff.md`

Non modificare `autopilot.cjs`, `policy.cjs` né i test di 03 e 04: ne farebbe decadere le ricevute. Se servono cambi lì, rispondi BLOCCATO indicando la fase da rifare.

## Comportamenti richiesti (dettaglio nei criteri del piano)
- `agent_id` presente: nessun effetto, come oggi.
- Stop con `stopCheck` che blocca: si restituisce quel blocco e l'autopilota non conta una continuazione.
- Stop con autopilota `on` e `status.next` non nullo: blocco con motivo che indica la prossima fase e il comando ICM.
- `next` nullo: `done`.
- Un blocco Stop che non ha prodotto continuazione (limite di Claude Code, rilevato secondo `decisions.stopLimit`): stato `paused` e messaggio esplicito («Claude Code ha interrotto la continuazione automatica…»). Mai `done`.
- Delega in background: `waiting`, nessun blocco.
- `autopilota stop` da chiunque: `off` immediato.
- Timeout Stop di 30 s: l'hook non esegue verify né check. Usa solo `status` ed esce in tempo.

## Test mirati
`node --test tests/autopilot-hook.test.cjs tests/coordinator-stop.test.cjs tests/autopilot.test.cjs`

## Procedura di qualità (orchestratore, dopo la revisione del diff; comandi dalla root)
Le forme esatte delle CLI e dei campi sono quelle fissate da `piano.json`. Dove differiscono da quanto scritto qui, vale il piano.
1. Prerequisito: crapper e mutator installati in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`). `node tools/ub-quality/ub-quality.cjs --check` dice cosa manca. Se mancano i tool, il controllo di qualità resta aperto e la fase non si chiude.
2. Revisione: il coordinatore legge il diff dei file della fase, test compresi, poi registra `node .claude/routing/quality-receipt.cjs review .icm/autopilota/05_hook <file della fase>`. Il comando produce `output/review.json` con commit base, diff e sha256 dei file.
3. Ricevuta: in Bash `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota/05_hook/output/quality.json --test-command "<testCommand del piano>" <file di codice della fase>`. In PowerShell imposta prima `$env:NODE_OPTIONS`. Il mutator è limitato ai file di codice della fase.
4. Ogni mutante sopravvissuto nel codice toccato si elimina con un test (si torna al worker) oppure si motiva come equivalente in `review.json`, nel formato del piano. Una funzione toccata con CRAP>=10 si rifattorizza: si torna al worker, la soglia non si abbassa.
5. `node .claude/routing/icm.cjs check .icm/autopilota/run.json 05_hook`.

Il worker esegue solo i test mirati del piano. Non lancia la suite completa né i tool di qualità, e non scrive `quality.json`/`review.json`.

## Verifica (manifest)
`node -e` dalla root:
1. fallisce se `coordinator-stop.cjs` non richiede `autopilot`;
2. poi esegue `node .claude/routing/quality-receipt.cjs check .icm/autopilota/05_hook --tests tests/autopilot-hook.test.cjs tests/coordinator-stop.test.cjs tests/autopilot.test.cjs`.

## Criterio di arresto
Test mirati verdi e solo i due file modificati.
