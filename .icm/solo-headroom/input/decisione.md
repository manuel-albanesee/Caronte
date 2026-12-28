# Decisione: solo Headroom recente, RTK spento

Prodotta da decisione-opus (D1-D11), con emendamenti dell'orchestratore (E1-E8) su fatti emersi dopo. Base Git a7444ee3.
Approvazione di manuel (28/12/2026, "si") a: 1) usare solo Headroom recente e spegnere RTK; 2) `caronte update` aggiorna anche un Headroom installato con pip oppure, se non riesce, mostra versione e comando.

## Fatti nuovi verificati
- Headroom 0.46.0 (ultima, 9/12/2026, commit af9f752c802aa9f249aa5be89e10f3f6bccb5623) provato con `caronte start` in una HOME temporanea: avvio, proxy e risposta riusciti, codice d'uscita del figlio conservato. NON toglie l'hook `rtk hook claude` dell'utente: deve farlo Caronte.
- Libreria 0.46.0 senza RTK: un tool_result di Bash (log di test) passa da 65.957 a 692 caratteri.
- `--no-rtk` c'è nell'aiuto della 0.28 e la PR 68 la passa già: tra un aggiornamento e l'altro l'hook non torna.

## Fase 01: RTK fuori dal kit
File: rtk-setup.cjs, rtk-permissions.cjs, install.cjs, headroom-setup.cjs, caronte.cjs (solo testo d'uso), .claude/hooks/gateguard-rtk.cjs, .claude/hooks/sync-dependencies.cjs, .claude/routing/caronte-home.cjs, previous-files.json, test.

- **D8. `.claude/hooks/gateguard-rtk.cjs` tiene nome e posizione** (le registrazioni installate puntano lì) ma non lancia più RTK: `run(input, gate, env = process.env)`. Evento non valido: stesso errore di oggi. Bash con GateGuard attivo: l'esito di `gate` se diverso dall'input (stessi controlli di oggi). Ogni altro caso `{}`. Via `isRtkDisabled` e il ramo RTK_DISABLED. `main` ignora argv[3]; percorso GateGuard vuoto = passa. Restano `isGateGuardDisabled` e `isAutonomousRtkHook`.
- **D4. Hook puro**: `isPureRtkHook(hook)` in rtk-setup.cjs, vero se `isAutonomousRtkHook(hook)` e: forma args con comando rtk[.exe] e args esattamente `['hook','claude']`; oppure senza args e testo solo `[percorso/]rtk[.exe] hook claude` o solo `[bash |sh ][percorso/]rtk-rewrite.sh`, virgolette e spazi nel percorso ammessi, barre rovesciate normalizzate, nessun `;`, `&`, `|`, `$(`, a capo fuori dal percorso.
- **D5. `retireRtkHooks(settings, file, report)`**: nei gruppi PreToolUse che coprono Bash (matcher assente o RegExp che accetta 'Bash'; matcher non valido: non si tocca) toglie gli hook puri e i gruppi rimasti vuoti per questo. Se ha tolto aggiunge `file` a `report.removed`; se resta un hook autonomo non puro aggiunge `file` a `report.manual`. Restituisce il numero di hook tolti. Settings senza hooks o PreToolUse non lista: 0, nessun cambio.
- **E1. `migrateGateHook(settings)`**: la registrazione vecchia di Caronte (args[0] = `${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs`, tre argomenti o matcher `^(Bash|PowerShell)$`) diventa subito matcher `^Bash$` e args `[hook, gateGuard]`, timeout e onFailure invariati, stessa posizione; con GateGuard vuoto si toglie. Così l'aggiornamento automatico basta e --verify resta true dopo `caronte update`.
- **E2. `retireRtk(root, settings, report)`**: chiama `retireRtkHooks` sui settings locali, `migrateGateHook`, e toglie dall'env `CARONTE_RTK_PATH`, `CARONTE_RTK_EXECUTABLE` e le RTK_* solo se il valore è sotto `<root>/.caronte/.rtk` (RTK_CONFIG_DIR, RTK_DB_PATH, RTK_RECALL_DB, RTK_TEE_DIR, RTK_AUDIT_DIR); valori scelti dall'utente restano. In install.cjs si chiama sempre (manuale e automatico) prima della preparazione di GateGuard.
- **D3.** Per `.claude/settings.json` di progetto `retireRtkHooks(project, '.claude/settings.json', rtkHooks)` va prima del confronto `JSON.stringify(project) !== before`.
- **D2, D1. `retireUserRtkHooks({ dry, headroom, env = process.env, home = os.homedir(), write })`** su `<CLAUDE_CONFIG_DIR o ~/.claude>/settings.json`. La chiamano solo comandi dati dall'utente, mai la SessionStart: `runInstall` dopo installFromCheckout e prima di setupFormal (`result.rtkHooks.user = ...`), e `caronte update` (fase 02). Restituisce:
  - assente o senza hook puri: `{ file, status: 'nessun hook' }`
  - illeggibile o non oggetto: `{ file, status: 'illeggibile', note: 'Settings utente illeggibili: non modificati. Togli a mano gli hook RTK autonomi.' }`
  - dry: `{ file, status: 'da rimuovere', hooks: n }`
  - Headroom non pronto (`headroom?.runtime` diverso da 'present' e 'installed', o `headroom.error`): `{ file, status: 'mantenuto', hooks: n, note: 'Headroom non disponibile: l’hook RTK autonomo resta finché Headroom non è installato.' }`
  - fatto: `{ file, status: 'rimosso', hooks: n, backup }`
  - se resta un hook combinato si aggiungono `manual: true` e `note: 'Hook RTK combinati con altri comandi: toglili a mano.'`
  Prima copia `file + '.caronte-' + ISO con ':' e '.' cambiati in '-' + '.bak'` con COPYFILE_EXCL, poi `write(file reale, testo, mode)`: BOM conservato, indentazione 2, a capo finale. Se `file` è un link simbolico si scrive il bersaglio (`fs.realpathSync`), come fa configureAutoUpdate. `write` è `atomicWrite` passata dal chiamante.
- **D6, D9. `prepareGateGuard({ dry, settings, gateGuard, bundledGateGuard, env = process.env })`** sostituisce prepareRtk: stessa scelta e stessi controlli di GateGuard di oggi (CARONTE_ECC_GATEGUARD, salvato, incluso; errore 'Indica il file ECC scripts/hooks/gateguard-fact-force.js.'). Restituisce `{ hook: 'reused' | 'configured' | 'planned' | 'non configurato', path?, entry? }`. Registrazione: matcher `^Bash$`, `node [hook, gateGuard]`, timeout 20, onFailure 'block'. Senza GateGuard nessuna registrazione. Via installRelease, releaseAssets, findExecutable, WinGet/brew/cargo, verifica del binario, removeStandaloneRtk, autonomousRtkHookFiles, prepareCheckedRtk e il messaggio "Sequenza GateGuard → RTK impossibile".
- install.cjs: il terzo parametro di `install` resta una funzione (`configureGate`), chiamata come oggi; `summary.gateGuard = status`, `summary.rtkHooks = { removed, manual }`; niente `summary.rtk`. 'rtk' esce dai percorsi `CARONTE_<NOME>_PATH` e da `dependencyPaths`. `rtkHooksClear({ removed, manual, user })` = `!removed.length && !manual.length && ['nessun hook', 'rimosso'].includes(user?.status) && !user?.manual`; `isComplete` chiede `gateGuard.hook === 'reused'` e `rtkHooksClear(rtkHooks)`. `installOutcome` senza rtk. `--gate-rtk` resta com'è (nome storico). `--rtk-path` (con o senza valore) è rifiutata con: 'L’opzione --rtk-path non è più supportata: Caronte non gestisce più RTK, l’output lo comprime Headroom.'
- **D10. rtk-permissions.cjs**: `CARONTE_ALLOW` = le 3 regole allow senza rtk; `CARONTE_ASK` = le 6 ask di oggi (anche quelle rtk: proteggono e basta, il binario dell'utente resta); `OBSOLETE_ALLOW` = le 11 allow con rtk. `syncPermissions(settings)`: toglie OBSOLETE_ASK e OBSOLETE_ALLOW, aggiunge CARONTE_ALLOW e CARONTE_ASK senza duplicati; regole utente intatte e in ordine; liste non valide: stesso errore di oggi. install.cjs la chiama sempre. Via RTK_ALLOW, applyRtkPermissions, removeRtkPermissions, rtkConfigured, syncRtkPermissions.
- headroom-setup.cjs: via addRtkToPath; `--no-rtk` resta; in `launchEnvironment` `HEADROOM_CONTEXT_TOOL` si toglie se vale `rtk` (maiuscole ignorate, spazi tolti). Va calcolata prima della prova dell'aiuto, che così avviene comunque. **E3**: versione 0.46.0, revisione af9f752c802aa9f249aa5be89e10f3f6bccb5623.
- caronte-home.cjs: via `relative.rtk`, rtkPaths, le RTK_* di caronteEnv e le cartelle `.rtk`. I dati vecchi in `.caronte/.rtk` restano sul disco; policy.json non cambia.
- sync-dependencies.cjs: `gateRtkStatus` diventa `gateGuardStatus(root, env)`: 'configurato', 'disattivato nell’ambiente', 'non configurato', 'indeterminato: modulo non trovato', 'indeterminato: hook PreToolUse non valido', 'indeterminato: settings non leggibili'; con un hook RTK autonomo si aggiunge '; hook RTK autonomo presente: esegui caronte update o caronte install-project per toglierlo'. Messaggio: 'Caronte: GateGuard ' + stato.
- caronte.cjs: testo d'uso senza RTK e senza `--rtk-path`.
- previous-files.json: in fondo a `sidebarHashes[file]` l'impronta sha256 a a7444ee3 dei file distribuiti cambiati (sotto `.claude/`), se non c'è già.

## Fase 02: aggiornamento
File: .claude/routing/dependencies.cjs, update-cli.cjs, caronte.cjs (testo), previous-files.json, tests/dependencies.test.cjs, tests/install-cli.test.cjs, tests/headroom-pip.test.cjs (nuovo).

- Via `repositories.rtk`, `rtkVersion`, `updateRtk`, la voce `rtk` di `sync`, `labels.rtk`; `sessionApply = ['ecc']`. sync-dependencies perde l'etichetta RTK (già in fase 01).
- **E4. `updateExternalHeadroom(executable, get, exec, platform, apply, root)`** per `headroomCli`: se `uvManaged` usa `updateUvHeadroom` di oggi; altrimenti `updatePipHeadroom`. La usano `startSync` e, con `headroomExecutable` passato nelle opzioni, `sync`. Senza `executable`, o se sta sotto `<root>/.caronte/.headroom`: `{ version: null, changed: false }`.
- **E5. `updatePipHeadroom`**:
  - Interprete: `launcherPython(executable)`. Legge il file e prende l'ultima riga `#!` che finisce con python[versione][.exe] (script Unix e launcher .exe di pip su Windows, che hanno la riga in coda prima dello zip); virgolette tolte. Se il file non è leggibile o non c'è riga: null. Se `executable` è già un interprete python (avvio con --headroom-python) si usa quello.
  - Stato, con quell'interprete: `-P -c <script>` che stampa JSON `{version, installer, user, editable}` da importlib.metadata (`INSTALLER`; `user` = pacchetto sotto site.getusersitepackages(); `editable` = direct_url.json presente). Timeout 15000, cwd la home.
  - Non gestibile (nessun interprete, stato illeggibile, installer diverso da 'pip', direct_url): versione da `executable --version` e, se esiste una versione nuova, `{ version, changed: false, pending, hint }` senza installare; `hint` = 'installato con un altro gestore (' + executable + '): aggiornalo con quello'.
  - Versione nuova con lo stesso major: con `apply` falso solo `pending`; su win32 se Headroom è in uso o non si può verificare: `{ version, changed: false, pending, error }` come per uv ('Headroom è in uso da N processi: aggiornamento a X rimandato. Chiudi le sessioni Headroom aperte e rilancia caronte update.'), con il comando manuale.
  - Installazione: `<python> -P -m pip --disable-pip-version-check install --no-input [--user se user] --only-binary=headroom-ai headroom-ai[proxy]==X`, timeout 600000, cwd la home. Poi rilegge lo stato e prova `executable --version`. Fallita: `error` con causa e ' Per farlo a mano, a sessioni Headroom chiuse: ' + comando completo tra virgolette dove serve.
  - Mai cambiare major: errore come oggi.
  - Processi in uso su Windows: conta i processi con ExecutablePath uguale all'eseguibile, oppure con Name python* e CommandLine che contiene 'headroom', escluso il processo PowerShell.
- **E6. update-cli.cjs**: trova l'eseguibile con lo stesso ordine di `caronte start` (settings `CARONTE_HEADROOM_PATH`, ambiente, PATH, ~/.local/bin, progetto) via `locateHeadroom`, esportando `selectHeadroom(root)` da headroom-setup.cjs che restituisce null se manca. Etichetta `headroomCli`: 'Headroom'. La riga del runtime di progetto non si stampa se ha versione null e quella esterna ha una versione. `describe` con `hint`: `Headroom 0.28.0: disponibile la 0.46.0, installato con un altro gestore (...): aggiornalo con quello.`
- **E7.** Dopo gli aggiornamenti `caronte update` chiama `retireUserRtkHooks({ dry: false, headroom, write: atomicWrite })`, con `headroom = { runtime: 'present' }` se un eseguibile Headroom esiste. Stampa solo se c'è qualcosa: 'Caronte | Hook RTK autonomo tolto da <file> (copia: <backup>).' oppure 'Caronte | <file>: <note>'. Un errore di scrittura non ferma il resto e dà uscita 1.
- **E8.** Nessun Headroom: 'Caronte | Headroom assente: esegui caronte install-project per installarlo.'

## Fase 03: documenti
CLAUDE.md (RTK non è più obbligatorio né citato come passaggio; GateGuard e FSR restano), README.md, README.it.md, GUIDA.md, DIPENDENZE.md, TECHNICAL.md, INSTALL_PROMPT.md, NOTICE.md, TELEMETRY.md, .claude/skills/ub-mode/SKILL.md, rollback.cjs (testo KEPT), CHANGELOG.md, nuova decisione in docs/decisioni. I documenti storici (VERIFICA.md, RICERCA.md, docs/*, doc/*) restano.

## Criteri
- c1: scenario di manuel (hook utente puro, Headroom presente): install-project riesce, l'hook sparisce, la copia esiste, --verify dà verified true.
- c2: --verify e --dry-run non scrivono nulla e con l'hook presente --verify dà verified false.
- c3: hook combinato intatto e segnalato; hook dell'utente non RTK intatti.
- c4: Headroom non disponibile: hook utente intatto.
- c5: progetto con la registrazione vecchia e solo aggiornamento automatico: GateGuard resta attivo su Bash, RTK non parte, --verify true.
- c6: nessun codice del kit avvia o installa rtk (fuori da tools/caronte-bench).
- c7: Headroom 0.28.0 installato con pip (anche --user) passa all'ultima versione con `caronte update`; se non può, si legge il comando.
- c8: funzioni nuove o toccate sotto CRAP 10 (salvo `install`, debito noto), mutator light, suite completa verde.

## Limiti
Il binario RTK non si disinstalla. I settings utente vengono riscritti con indentazione 2. tools/caronte-bench tiene le sue regole rtk: misura conclusa. RTK.md in ~/.claude (se `rtk init` l'ha creato) resta.
