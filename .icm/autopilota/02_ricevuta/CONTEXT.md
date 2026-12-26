# Fase 02_ricevuta: ricevuta di qualità verificabile (quality-receipt + ub-quality --receipt)

Comandi dalla root. Percorsi in backtick relativi alla root. Link relativi a questa cartella:
- piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["02_ricevuta"]` e `decisions`;
- disegno: [../input/disegno.md](../input/disegno.md), sezione 1, parte «ricevuta di qualità».

## Obiettivo
Rendere la qualità ub-mode un fatto verificabile da `icm.cjs check`, invece che una dichiarazione nell'handoff.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.icm/autopilota/input/disegno.md`
- `tools/ub-quality/ub-quality.cjs` e `tests/ub-quality.test.cjs`, entrambi anche output
- `.claude/routing/icm.cjs`, in sola lettura: formato del manifest e del lock

## Output (uniche scritture ammesse)
Worker, `implementazione-sonnet`, Sonnet 5.5 medium, con TDD (test prima del codice):
- `.claude/routing/quality-receipt.cjs` (nuovo), CLI `review <dir-fase> <file...>` e `check <dir-fase> --tests <file...>`, con funzioni esportate per i test.
- `tests/quality-receipt.test.cjs` (nuovo).
- `tools/ub-quality/ub-quality.cjs`: opzione `--receipt <path>` su `--run`.
- `tests/ub-quality.test.cjs`: copre `--receipt` con tool finti in una directory temporanea. I test esistenti restano, compresi quelli su `CLAUDE.md` e sulla skill ub-mode.

Orchestratore:
- `.icm/autopilota/02_ricevuta/output/quality.json` e `review.json`, prodotti con il wrapper appena modificato.
- `.icm/autopilota/02_ricevuta/output/autopilota-001/handoff.md`: log di azioni e motivi, test eseguiti, mutanti motivati.

## Requisiti (il dettaglio è nei criteri del piano)
1. `check` fallisce (exit diverso da 0) se:
   - manca `quality.json` o `review.json`;
   - `<dir-fase>/../run.json` non contiene la fase;
   - un output di codice della fase (output non `.icm/` con estensione supportata da ub-quality) manca nella ricevuta o ha sha256 diverso dal file corrente, con CRLF normalizzato;
   - un file della ricevuta non è nel diff di `review.json`;
   - un test di `--tests` non compare nel comando di test registrato;
   - `node --test <--tests>` fallisce;
   - lo sha di un log registrato non corrisponde;
   - una funzione toccata ha CRAP>=10;
   - un mutante sopravvissuto non è motivato.
2. Funzione toccata: funzione nuova, oppure il cui intervallo di righe interseca le righe cambiate nel diff rispetto al commit base di `review.json`. Le funzioni preesistenti non toccate non bloccano. Casi minimi nei test:
   - non toccata con CRAP 15: passa;
   - nuova con CRAP 12: fallisce;
   - toccata con CRAP 9: passa;
   - toccata con CRAP 10: fallisce.
3. `--receipt` registra file e sha256, test command, exit code, percorso e sha256 dei log (posizione secondo `decisions.logLocation`), CRAP per funzione e sopravvissuti. Senza `--receipt`, il comportamento attuale di `--run` non cambia.
4. Il check NON esegue crapper né mutator, quindi è veloce e deterministico. Valida la ricevuta ed esegue soltanto `node --test`.
5. Il codice gira su Windows e Linux con Node 22 e 24. Usa `execFileSync`/`spawnSync` con `process.execPath`, nessuna shell, e Git invocato tramite `execFileSync('git', [...])`. Le fixture stanno in `fs.mkdtempSync(os.tmpdir())`, con un repository Git temporaneo quando serve un commit base. I test funzionano con una root che contiene symlink.

## Test mirati
`node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs`.

## Procedura di qualità (orchestratore, dopo la revisione del diff; comandi dalla root)
Le forme esatte delle CLI e dei campi sono quelle fissate da `piano.json`. Dove differiscono da quanto scritto qui, vale il piano.
1. Prerequisito: crapper e mutator installati in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`). `node tools/ub-quality/ub-quality.cjs --check` dice cosa manca. Se mancano i tool, il controllo di qualità resta aperto e la fase non si chiude.
2. Revisione: il coordinatore legge il diff dei file della fase, test compresi, poi registra `node .claude/routing/quality-receipt.cjs review .icm/autopilota/02_ricevuta <file della fase>`. Il comando produce `output/review.json` con commit base, diff e sha256 dei file.
3. Ricevuta: in Bash `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota/02_ricevuta/output/quality.json --test-command "<testCommand del piano>" <file di codice della fase>`. In PowerShell imposta prima `$env:NODE_OPTIONS`. Il mutator è limitato ai file di codice della fase.
4. Ogni mutante sopravvissuto nel codice toccato si elimina con un test (si torna al worker) oppure si motiva come equivalente in `review.json`, nel formato del piano. Una funzione toccata con CRAP>=10 si rifattorizza: si torna al worker, la soglia non si abbassa.
5. `node .claude/routing/icm.cjs check .icm/autopilota/run.json 02_ricevuta`.

Il worker esegue solo i test mirati del piano. Non lancia la suite completa né i tool di qualità, e non scrive `quality.json`/`review.json`.

## Verifica (manifest)
`node -e` dalla root, in tre passi:
1. `node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs`, indipendente dal modulo stesso;
2. controllo negativo: `check` su una directory temporanea vuota deve fallire;
3. `node .claude/routing/quality-receipt.cjs check .icm/autopilota/02_ricevuta --tests tests/quality-receipt.test.cjs tests/ub-quality.test.cjs`.

## Criterio di arresto
Test mirati verdi e file scritti: il worker si ferma qui. La fase si chiude solo con check ICM e ricevuta valida.
Se serve toccare un file non elencato, rispondi BLOCCATO.
