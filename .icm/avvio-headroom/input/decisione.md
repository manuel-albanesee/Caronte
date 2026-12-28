# Decisione: caronte start e l'hook RTK di Headroom fino alla 0.33.0

Prodotta da decisione-opus. Correzioni dell'orchestratore con fatti nuovi: opzione `--no-rtk` (D1) e limite di tempo della prova (D4).

## Decisioni
- **D1. Si guarda l'aiuto, non la versione.** L'opzione `--no-rtk` si aggiunge solo se l'output (stdout più stderr) di `[...entry] wrap claude --help` la contiene come parola: `/(^|\s)--no-rtk\b/m`. Fatto verificato nei sorgenti: `--no-rtk` c'è in 0.21.8, 0.25.0 e da 0.28.0 a 0.33.0; `--no-context-tool` è il suo alias, ma manca nella 0.21.8. Dalla 0.34.0 nessuna delle due compare nell'aiuto. Test: T1, T2.
- **D2. Una scelta già fatta si rispetta.** Niente prova e niente opzione se prima di `--` ci sono `--no-context-tool`, `--no-rtk`, `--context-tool` o `--context-tool=<x>`, oppure se nell'ambiente di avvio `HEADROOM_CONTEXT_TOOL` non è vuoto e non è `rtk` (maiuscole ignorate). Quello che segue `--` va a Claude Code e non conta. Test: T3, T4, T5.
- **D3. Posizione.** `[...entry, 'wrap', 'claude', '--no-rtk', ...args]`. Test: T1, T4, T6.
- **D4. Una prova fallita non blocca l'avvio.** Si usa `execute(root, executable, args, 10000)`, lo stesso limite di `probeHeadroom`. Con `status` diverso da 0 o `error` l'opzione non si aggiunge e si scrive una riga: `Caronte | Aiuto di Headroom non disponibile (<commandError>): avvio senza --no-rtk.`. Se l'aiuto funziona ma non contiene l'opzione, nessun messaggio. Test: T2, T7.
- **D5. La prova viene dopo `startSync`**, perché l'aggiornamento può cambiare la versione. Test: T9.
- **D6. In `caronte.cjs` `start` diventa una riga**: `async function start(args) { return require('./headroom-setup.cjs').startHeadroom(process.cwd(), args); }`. Oggi ha oltre 20 punti di decisione e non si può caricare in un test. `describe` si toglie da `caronte.cjs`.
- **D7. Le funzioni stanno in `headroom-setup.cjs`**, non in un modulo nuovo: la copia parziale di `tests/auto-update.test.cjs` contiene quel file. I `require` di auto-update, ecc-setup, dependencies, terminal-ui, caronte-home e update-cli restano dentro le funzioni, per evitare cicli.
- **D8. Il test di routing si aggiorna in modo esatto.** Le chiamate attese diventano due righe nell'ordine: `["wrap","claude","--help"]` (con `pythonEntry` davanti se serve) e poi gli argomenti di oggi. Il finto Headroom esce con 23 anche per l'aiuto, quindi l'opzione non si aggiunge. Le altre asserzioni non cambiano.

## Funzioni in headroom-setup.cjs, tutte esportate
- `async startHeadroom(root, args, deps = startDependencies())`: stesso ordine e stessi messaggi di oggi (update, settings, python, eseguibile, ripristino ECC, startSync, logo, env, argomenti, spawn); restituisce il processo figlio. Va divisa finché ogni funzione è sotto 10.
- `startDependencies()`: `{ updateProject, startSync, showLogo, repairManagedEccRuntime, spawn, log, hasGit, run }`.
- `splitPythonOption(args)`: `{ args, wrapOptions, pythonOption }`; con due opzioni lancia `Usa --headroom-python una sola volta.`.
- `launchEnvironment(root, settings, wrapOptions, base = process.env)`: l'env di oggi.
- `needsContextGuard(wrapOptions, env)`: D2. `supportsNoRtk(result)`: D1.
- `headroomLaunchArgs(root, executable, entry, args, env, { run = execute, log })`: D3 e D4.
- `reportSync(results, log)` ed `exitCodeFor(code, signal)`: il comportamento di oggi.

## File da toccare
`caronte.cjs`, `headroom-setup.cjs`, `tests/routing.test.cjs` (solo il confronto di D8), nuovo `tests/headroom-start.test.cjs`, `CHANGELOG.md`.

## Test in tests/headroom-start.test.cjs (non chiama install; `run` finto che registra)
- T1: aiuto 0.28 (`  --no-context-tool, --no-rtk  Skip CLI context-tool setup`), args `['--verbose']`: `['wrap','claude','--no-rtk','--verbose']`, una sola prova con 10000.
- T2: aiuto senza l'opzione, stato 0: argomenti invariati, nessun messaggio.
- T3: ognuna delle quattro forme di D2: nessuna prova, argomenti invariati.
- T4: `['-r','--','--no-rtk']` con aiuto 0.28: `['wrap','claude','--no-rtk','-r','--','--no-rtk']`.
- T5: `HEADROOM_CONTEXT_TOOL` `lean-ctx`: nessuna prova; `rtk`, `RTK` e vuoto: la prova parte.
- T6: entry `pythonEntry`, prova e avvio.
- T7: stato 2, ETIMEDOUT ed EACCES: nessuna eccezione, nessuna opzione, un solo messaggio.
- T8: avvio vero di `caronte start --verbose` con un finto Headroom 0.28: codice 23 e chiamate esattamente `["wrap","claude","--help"]` e `["wrap","claude","--no-rtk","--verbose"]`. Il finto eseguibile segue lo stesso schema di routing.test.cjs anche su Windows.
- T9: `startHeadroom` con dipendenze finte: ordine update, startSync, prova, spawn; doppio `--headroom-python`; eseguibile assente; errore di startSync registrato e avvio che continua; `exitCodeFor` (23,null) 23, (null,'SIGINT') 130, (null,null) 1; evento `error` registrato con codice 1; messaggi di aggiornamento kit ed ECC; env (HEADROOM_CODE_MEMORY, PATH di RTK).
- T10: routing aggiornato verde; `tests/auto-update.test.cjs` verde senza modifiche.

## Criteri di accettazione
- c1: T1-T10 verdi, nessun test saltato o indebolito.
- c2: funzioni toccate sotto CRAP 10; mutator light con il solo `tests/headroom-start.test.cjs`; sopravvissuti uccisi o equivalenti motivati.
- c3: `tests/auto-update.test.cjs` identico alla base; in `tests/routing.test.cjs` cambia solo il test di D8.
- c4: prova vera con Headroom 0.28.0 e RTK 1.4.0 in una HOME temporanea: con `caronte start` i settings utente non ricevono `rtk hook claude`.

## Limiti da dichiarare
- Un hook già scritto non viene tolto.
- Chi lancia `headroom wrap claude` senza Caronte non è protetto.
- Un avvio di Headroom in più, circa 0,3 s misurati su Linux.

## Alternative scartate
Confronto della versione (serve comunque una chiamata); lettura dei metadati del pacchetto (percorsi diversi tra uv, pip e venv); pulizia dei settings dopo l'avvio (corsa con Headroom e scrittura in file dell'utente); modulo nuovo (rompe la copia di auto-update).
