# Decisione (decisione-opus, 27/12/2026; percorsi verificati dal coordinatore sul codice)

- D1. Nelle 8 regole colpite `X:*)` diventa `X*)`: le 6 di `.claude/settings.routing.example.json` e le 2 di RTK_ASK. Le altre regole non cambiano.
- D2. `rtk-permissions.cjs`: `OBSOLETE_ASK` (Object.freeze, le 8 stringhe vecchie esatte) e `removeObsoleteAsk(settings)`: usa `ruleList(settings, 'ask', false)`, toglie solo quelle stringhe, non crea chiavi, restituisce settings. Esportate entrambe.
- D3. `install.cjs`: `removeObsoleteAsk(settings)` come prima istruzione di `syncRtkPermissions`, fuori dai rami, più l'import. Il corpo di `install` non si tocca.
- D4. `rtk-setup.cjs`: `autonomousRtkHookFiles(sources)`, con sources elenco di coppie [file, settings|null], restituisce i file con hook autonomo nell'ordine dato, esportata. Una funzione `userSettingsFile(env, home)` dà il percorso usato anche da `readUserSettings`. In `prepareRtk` il controllo usa le coppie `.claude/settings.json` (project), `userSettingsFile(env, home)` (userSettings), `.claude/settings.local.json` (settings). prepareRtk non riceve la root: i due file di progetto si nominano col percorso relativo.
  Messaggio: `Sequenza GateGuard → RTK impossibile: hook RTK autonomi in <file, file>. Rimuovili e rilancia l'installazione.` Il controllo `userSettings === null` resta com'è.
- D5. `.claude/hooks/sync-dependencies.cjs` resta fuori.
- D6. `previous-files.json`: lo sha256 dell'esempio a e992ff9 in fondo a `sidebarHashes['.claude/settings.routing.example.json']`.

## Test (tests/rtk-allow.test.cjs, che funziona col mutator)
- T1 elenco atteso di RTK_ASK aggiornato con le 2 forme `apply*`.
- T2 removeObsoleteAsk: toglie le 8, lascia regola utente e forme nuove, seconda passata uguale, nessuna chiave creata su settings vuoti, errore se ask non è una lista.
- T3 migrazione: progetto con le 8 vecchie e una regola utente, install con RTK, senza RTK e automatica: nessuna vecchia, utente intatta, le 6 nuove presenti, seconda installazione senza cambi.
- T4 nessuna regola ask dell'esempio o di RTK_ASK unisce un `*` interno al suffisso `:*`; ogni voce di OBSOLETE_ASK ha la sostituta tra le regole distribuite.
- T5 autonomousRtkHookFiles: solo i file con hook, ordine dato, null ammesso; prepareRtk nomina il file utente (anche con CLAUDE_CONFIG_DIR), quello di progetto e quello locale, e non gli altri.
- tests/routing.test.cjs non cambia.

## Criteri
c1 tests/rtk-allow passa. c2 tests/routing passa senza modifiche. c3 migrazione T3. c4 T4. c5 messaggio con i soli file coinvolti e parole «hook RTK autonomi». c6 hash precedente. c7 CRAP<10 sulle funzioni toccate salvo debito già presente, mutator light senza sopravvissuti non motivati, Dryer riportato.

## Documenti
CHANGELOG.md (nuova prima sezione dopo il titolo): effetto misurato, migrazione, messaggio con il file. Limiti: PowerShell non provato; l'avviso d'avvio di sync-dependencies non dice ancora il file. README: nessun cambio, il conto di 20 regole resta giusto.

## Emendamento D7 (decisione-opus, 27/12/2026)
D7 sostituisce D5. Riconosciuto anche l'hook che lancia rtk tramite una variabile (hook A di fatti.md), con una sola funzione al posto delle due copie. In `.claude/hooks/gateguard-rtk.cjs`, esportata:
```js
const DIRECT_RTK_HOOK = /(?:^|[\s/"'])rtk(?:\.exe)?["']?\s+hook\s+claude(?=[\s;&|)"']|$)/i;
const RTK_REWRITE = /(?:^|[\s/"'])rtk-rewrite\.sh(?:["'\s]|$)/i;
const RTK_WORD = /(?:^|[^\w.-])rtk(?:\.exe)?(?![\w.-])/i;
const VARIABLE_HOOK = /(?:^|[\s;&|(])["']?\$\{?\w+\}?["']?\s+hook\s+claude(?=[\s;&|)"']|$)/i;
```
- `isArgsRtkHook(command, args)`, `isTextRtkHook(command)` (diretto, oppure rewrite, oppure parola rtk più variabile) e `isAutonomousRtkHook(hook)`: false se `hook?.type` non è `command`; barre rovesciate normalizzate; con `args` usa la prima, altrimenti la seconda.
- `rtk-setup.cjs`: `hasBashHook` usa `group.hooks?.some?.(isAutonomousRtkHook)`. `.claude/hooks/sync-dependencies.cjs`: `const autonomous = hooks.some(isAutonomousRtkHook)`. Il messaggio d'avvio non cambia. `gateRtkStatus` si spezza (`readBashHooks`) solo se crapper la dà a 10 o più.
- Impronte precedenti (base e992ff9) di `gateguard-rtk.cjs` e `sync-dependencies.cjs` in fondo a `sidebarHashes`.
- T6 (tests/rtk-allow.test.cjs), veri: testo esatto di A; `rtk hook claude`; `rtk hook claude; exit 0`; `rtk hook claude && true`; `sh -c "rtk hook claude"`; `RTK=$(command -v rtk); "${RTK}" hook claude`; `bash ~/.claude/hooks/rtk-rewrite.sh`; `C:\bin\rtk.exe` con args hook, claude. Falsi: hook del kit; `R=$(command -v rtk); "$R" hook --help`; `"$X" hook claude`; `node rtk-setup.cjs; "$R" hook claude`; `rtk hook claudex`; `rtk hook claude-code`; `rtk gain`; A con type prompt; null.
- T7: `prepareRtk` con il solo A nei settings utente nomina quel file; `gateRtkStatus` con il solo A e l'hook del kit dà «conflitto».
- Limite accettato: una variabile che non cita rtk (`"$RTK_BIN" hook claude` senza altro) non è riconosciuta, perché RTK_BIN non è la parola rtk.
- Changelog: anche questo punto.

## Emendamento D8 (decisione-opus, 27/12/2026)
Motivo: la ricevuta rifiuta ogni funzione toccata con CRAP di 10 o più. `prepareRtk` (170 righe) e `gateRtkStatus` non passano; rifare `prepareRtk` è fuori da questa PR.
- D8a. `prepareRtk` torna identica alla base e992ff9: nessuna riga del corpo cambia; il suo controllo generico e quello sui settings illeggibili restano. Davanti c'è `prepareCheckedRtk(config, options = {})`: prende env, home e userSettings (passato, anche null, oppure letto), chiama `removeStandaloneRtk(config.settings)`, lancia l'errore di D4 con i file, poi `prepareRtk(config, { ...options, env, home, userSettings })`. Export: `prepareRtk: prepareCheckedRtk`. Chiamanti e test esistenti non cambiano.
- D8b. `gateRtkStatus` si divide, con gli stessi testi: `readBashHooks(files)` dà `{ hooks }` o `{ error }`; `rtkConflictStatus(hooks)` dà `{ status }` o `{ coordinator }`; `coordinatorStatus(coordinator, env)` dà il testo finale.
- D8c. Nuovo `tests/rtk-autonomo.test.cjs`, senza `install`: contiene T2, T4, T5, T6, T7, una prova di `syncRtkPermissions` e i casi di copertura delle funzioni toccate. T1 e T3 restano in `tests/rtk-allow.test.cjs`. Ricevuta, crapper e mutator usano il file nuovo, perché con `rtk-allow` il mutator non prepara il worker per i file in `.claude/hooks`. Entrambi i file girano nei test mirati.

## Emendamento D9 (coordinatore, 28/12/2026, dopo la CI della PR 65)
`rtk-setup.cjs` richiede ora `.claude/hooks/gateguard-rtk.cjs`. In un clone vero il file c'è sempre. Due copie parziali del kit costruite dai test non lo contengono: l'elenco `updaterFiles` di `tests/auto-update.test.cjs` e `copyKit` di `tests/formal-doctor.test.cjs`. Si aggiunge il file a quelle copie, come già fatto per i moduli richiesti in precedenza. Nessuna asserzione cambia. In locale i test di auto-update erano saltati, perché al clone mancava la storia Git.
