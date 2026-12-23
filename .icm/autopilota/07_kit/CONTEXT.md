# Fase 07_kit: distribuzione nel kit e aggiornamento senza falsi conflitti

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["07_kit"]` e `decisions.ubQualityDistribution`.

## Obiettivo
Chi aggiorna Caronte deve ricevere i file modificati dalla catena senza conflitti spuri, e la suite deve tornare verde.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.claude/routing/quality-receipt.cjs` (02)
- `install.cjs`, `previous-files.json` e `tests/ptc-v3-install.test.cjs` (anche output)
- `tests/routing.test.cjs` (sola lettura; alla riga ~465 prova un aggiornamento con previous-files)

## Output (uniche scritture ammesse)
Worker, `implementazione-sonnet`, Sonnet 5.5 medium, TDD:
- `install.cjs`:
  - aggiungere `previous.autopilotHashes?.[rel]` nell'elenco degli hash precedenti noti (righe ~89-92, accanto a `ptcV3Hashes`);
  - se `decisions.ubQualityDistribution` lo prevede, estendere `kitAsset` a `tools/ub-quality/`, e a nient'altro.
- `previous-files.json`: nuova chiave `autopilotHashes`, `{percorso: sha256}` con il contenuto a commit 9b69fd9 (CRLF normalizzato come negli altri test) di ogni file kit già esistente a 9b69fd9 e modificato dalla catena. Il calcolo usa `git diff --name-only 9b69fd9` filtrato con `kitAsset`, esclusi i file nuovi. Ci sono almeno `.claude/routing/policy.cjs` e `.claude/hooks/coordinator-stop.cjs`.
- `tests/ptc-v3-install.test.cjs`: fissare il confronto all'intervallo `c6d3983..9b69fd9` (`git diff --name-only c6d3983 9b69fd9`) invece del working tree, così il test non dipende più dalle modifiche future.
- `tests/autopilot-install.test.cjs` (nuovo): ORIGIN `9b69fd9` contro il working tree, con `assert.deepStrictEqual(previous.autopilotHashes, expected)`. Il test viene saltato se il commit manca, come il test ptc-v3. Prova anche che un file kit con l'hash rilasciato a 9b69fd9 si aggiorna senza conflitto.

Orchestratore:
- `.icm/autopilota/07_kit/output/quality.json`, `review.json`
- `.icm/autopilota/07_kit/output/autopilota-001/handoff.md`

Non toccare file di 02-06: ne farebbe decadere le ricevute.

## Test mirati
`node --test tests/autopilot-install.test.cjs tests/ptc-v3-install.test.cjs tests/routing.test.cjs`

## Procedura di qualità (orchestratore, dopo la revisione del diff; comandi dalla root)
Le forme esatte delle CLI e dei campi sono quelle fissate da `piano.json`. Dove differiscono da quanto scritto qui, vale il piano.
1. Prerequisito: crapper e mutator installati in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`). `node tools/ub-quality/ub-quality.cjs --check` dice cosa manca. Se mancano i tool, il controllo di qualità resta aperto e la fase non si chiude.
2. Revisione: il coordinatore legge il diff dei file della fase, test compresi, poi registra `node .claude/routing/quality-receipt.cjs review .icm/autopilota/07_kit <file della fase>`. Il comando produce `output/review.json` con commit base, diff e sha256 dei file.
3. Ricevuta: in Bash `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota/07_kit/output/quality.json --test-command "<testCommand del piano>" <file di codice della fase>`. In PowerShell imposta prima `$env:NODE_OPTIONS`. Il mutator è limitato ai file di codice della fase.
4. Ogni mutante sopravvissuto nel codice toccato si elimina con un test (si torna al worker) oppure si motiva come equivalente in `review.json`, nel formato del piano. Una funzione toccata con CRAP>=10 si rifattorizza: si torna al worker, la soglia non si abbassa.
5. `node .claude/routing/icm.cjs check .icm/autopilota/run.json 07_kit`.

Il worker esegue solo i test mirati del piano. Non lancia la suite completa né i tool di qualità, e non scrive `quality.json`/`review.json`.

## Verifica (manifest)
`node -e` dalla root. Fallisce se:
- `autopilotHashes` manca o non contiene sha256 per `policy.cjs` e `coordinator-stop.cjs`;
- `install.cjs` non legge `previous.autopilotHashes`;
- il test ptc-v3 non è fissato a `9b69fd9`.

Poi esegue `node .claude/routing/quality-receipt.cjs check .icm/autopilota/07_kit --tests tests/autopilot-install.test.cjs tests/ptc-v3-install.test.cjs tests/routing.test.cjs`.

## Dopo la fase (orchestratore)
Suite completa: è il primo punto in cui deve tornare verde. Il risultato va riportato nell'handoff.

## Criterio di arresto
Test mirati verdi e solo i quattro file elencati.
