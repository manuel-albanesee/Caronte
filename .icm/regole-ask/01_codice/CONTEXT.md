# 01_codice - regole ask efficaci, migrazione e riconoscimento unico degli hook RTK autonomi

Run: `.icm/regole-ask/run.json`, base Git `e992ff9`. Precondizione: nessuna (prima fase).
Comandi dalla root del progetto.

## Obiettivo
Implementare D1-D4, D6, D7 (che sostituisce D5) e D8 di [decisione.md](../input/decisione.md) sui fatti di [fatti.md](../input/fatti.md):
un `*` interno insieme al suffisso `:*` è letterale per Claude Code, quindi le 8 regole ask colpite
non chiedono mai conferma. Diventano `X*)`, i progetti già installati perdono le vecchie e il
blocco di `prepareRtk` nomina i file con hook RTK autonomo. Un'unica funzione,
`isAutonomousRtkHook`, riconosce l'hook autonomo anche quando lancia rtk tramite una variabile
(hook A di fatti.md), sia nell'installazione sia nell'avviso d'avvio. Con D8 ogni funzione
toccata deve stare sotto CRAP 10: `prepareRtk` resta identica alla base e il nuovo controllo
sta in un involucro, `gateRtkStatus` si divide.

## Scelte confermate
- D1: nelle 8 regole `X:*)` diventa `X*)`: 6 in `permissions.ask` di
  `.claude/settings.routing.example.json` (Bash e PowerShell di `*delivery.cjs apply`,
  `*caronte.cjs isolate enable`, `*caronte.cjs isolate disable`) e 2 in `RTK_ASK`
  (`rtk node *delivery.cjs apply`, `rtk proxy node *delivery.cjs apply`). Le altre regole restano.
- D2: `rtk-permissions.cjs` esporta `OBSOLETE_ASK` (`Object.freeze`, le 8 stringhe vecchie
  esatte) e `removeObsoleteAsk(settings)`: usa `ruleList(settings, 'ask', false)`, toglie solo
  quelle stringhe, non crea chiavi, restituisce `settings`.
- D3: `install.cjs`: `removeObsoleteAsk(settings)` prima istruzione di `syncRtkPermissions`, fuori
  dai rami, più l'import. Il corpo di `install` non si tocca (complessità già alta).
- D4: `rtk-setup.cjs`: `autonomousRtkHookFiles(sources)` esportata (coppie `[file, settings|null]`,
  file con hook nell'ordine dato) e `userSettingsFile(env, home)` riusata da `readUserSettings`.
  In `prepareRtk` le coppie sono `.claude/settings.json` (project), `userSettingsFile(env, home)`
  (userSettings), `.claude/settings.local.json` (settings); con D8a il controllo sta in
  `prepareCheckedRtk`, non in `prepareRtk`. Messaggio esatto:
  `Sequenza GateGuard → RTK impossibile: hook RTK autonomi in <file, file>. Rimuovili e rilancia l'installazione.`
  Il ramo `userSettings === null` resta com'è.
- D7 (sostituisce D5): `.claude/hooks/gateguard-rtk.cjs` esporta `isAutonomousRtkHook(hook)`, con
  `isArgsRtkHook(command, args)`, `isTextRtkHook(command)` e le quattro espressioni
  `DIRECT_RTK_HOOK`, `RTK_REWRITE`, `RTK_WORD`, `VARIABLE_HOOK` copiate esatte dall'emendamento.
  false se `hook?.type` non è `command`; barre rovesciate normalizzate; con `args` decide
  `isArgsRtkHook`, altrimenti `isTextRtkHook` (diretto, oppure rewrite, oppure parola rtk più
  variabile). `rtk-setup.cjs`: `hasBashHook` usa `group.hooks?.some?.(isAutonomousRtkHook)`.
  `sync-dependencies.cjs`: `const autonomous = hooks.some(isAutonomousRtkHook)`; il messaggio
  d'avvio non cambia. La divisione di `gateRtkStatus` è ora obbligatoria (D8b).
  Limite accettato: `"$RTK_BIN" hook claude` senza la parola rtk non è riconosciuto.
- D6 e D7: in `previous-files.json` accoda in fondo a `sidebarHashes[<file>]` lo sha256 del file a
  `e992ff9` per `.claude/settings.routing.example.json`, `.claude/hooks/gateguard-rtk.cjs` e
  `.claude/hooks/sync-dependencies.cjs`. Per i due hook la chiave alla base non esiste: si crea con
  la sola impronta. Nient'altro cambia.
- D8a: `prepareRtk` resta identica a `e992ff9` (nessuna riga del corpo cambia; restano il controllo
  generico e quello sui settings illeggibili). Davanti c'è `prepareCheckedRtk(config, options = {})`:
  prende `env`, `home` e `userSettings` (passato, anche `null`, oppure letto), chiama
  `removeStandaloneRtk(config.settings)`, lancia l'errore di D4 con i file, poi
  `prepareRtk(config, { ...options, env, home, userSettings })`. Export `prepareRtk: prepareCheckedRtk`;
  chiamanti e test esistenti non cambiano.
- D8b: `gateRtkStatus` in `sync-dependencies.cjs` si divide con gli stessi testi:
  `readBashHooks(files)` dà `{ hooks }` o `{ error }`, `rtkConflictStatus(hooks)` dà `{ status }` o
  `{ coordinator }`, `coordinatorStatus(coordinator, env)` dà il testo finale.
- D8c: nuovo `tests/rtk-autonomo.test.cjs`, senza `install`: T2, T4, T5, T6, T7, una prova di
  `syncRtkPermissions` e i casi di copertura delle funzioni toccate. T1 e T3 restano in
  `tests/rtk-allow.test.cjs`. Ricevuta, crapper e mutator usano il file nuovo (con `rtk-allow` il
  mutator non prepara il worker per i file in `.claude/hooks`); entrambi girano nei test mirati.

## Chi scrive cosa
Worker implementazione-sonnet (o ecc-tdd-guide), TDD: prima T1-T7 (divisi come in D8c), poi il codice. L'orchestratore
prepara baseline e piano (`delivery.cjs plan`), rivede il diff, lancia crapper e mutator in
modalità light sui soli file di codice del piano (compresi `gateguard-rtk.cjs` e `sync-dependencies.cjs`) con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`
e `--test-command "node --test tests/rtk-autonomo.test.cjs"`, poi il check. Test mirati:
`node --test tests/rtk-allow.test.cjs tests/rtk-autonomo.test.cjs tests/routing.test.cjs`. Niente suite completa in
locale (delibera di manuel): solo test mirati, crapper e mutator light.

## File esatti
- `rtk-permissions.cjs`: `RTK_ASK` (2 voci), `OBSOLETE_ASK`, `removeObsoleteAsk`, export.
- `install.cjs`: import e prima istruzione di `syncRtkPermissions`.
- `rtk-setup.cjs`: `autonomousRtkHookFiles`, `userSettingsFile`, `prepareCheckedRtk` con controllo e
  messaggio, `hasBashHook` con `isAutonomousRtkHook`, export; `prepareRtk` invariata.
- `.claude/hooks/gateguard-rtk.cjs`: espressioni, `isArgsRtkHook`, `isTextRtkHook`, `isAutonomousRtkHook`, export
  (nessun effetto quando richiesto come modulo).
- `.claude/hooks/sync-dependencies.cjs`: `autonomous` con `isAutonomousRtkHook`, `readBashHooks`,
  `rtkConflictStatus`, `coordinatorStatus`.
- `.claude/settings.routing.example.json`: le 6 regole ask.
- `previous-files.json`: solo le tre impronte di D6 e D7.
- `tests/rtk-allow.test.cjs`: T1 e T3.
- `tests/rtk-autonomo.test.cjs` (nuovo, senza `install`): T2, T4-T7, `syncRtkPermissions`, copertura;
  è il file per ricevuta, crapper e mutator (`tests/routing.test.cjs` non è usabile dal mutator).
- Output di fase: `output/quality.json`, `output/review.json`,
  `output/regole-ask-001/handoff.md` con log di azioni e motivi e riga
  `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- Vietato toccare: `tests/routing.test.cjs`, README.

## Criteri di accettazione
c1-c7 di decisione.md. Il verify (in `run.json`) fallisce se: `tests/routing.test.cjs` differisce da
`e992ff9`; il testo di `prepareRtk` in `rtk-setup.cjs`, dalla riga che inizia con `function prepareRtk(`
alla prima riga che è solo `}`, differisce da quello a `e992ff9` (D8a); per uno dei tre file distribuiti l'ultimo elemento di `sidebarHashes` non è l'hash a
`e992ff9`, o tolte le tre impronte (e le chiavi rimaste vuote che alla base non esistevano)
`previous-files.json` differisce dalla base; una regola ask
dell'esempio o di `RTK_ASK` ha `*` interno e suffisso `:*`; `OBSOLETE_ASK` non è un array congelato
delle 8 stringhe vecchie, o manca una sostituta `X*)`; `removeObsoleteAsk` non toglie solo le
vecchie, non restituisce `settings` o crea chiavi su `{}`; manca l'export `autonomousRtkHookFiles`;
`gateguard-rtk.cjs` non esporta `isAutonomousRtkHook` o questa non è vera per `rtk hook claude` e
per l'hook A di fatti.md, falsa per `null` e per l'hook del kit (`command: "node"` con `args`);
l'handoff manca della riga `Dryer:`;
`node --test tests/rtk-allow.test.cjs tests/rtk-autonomo.test.cjs tests/routing.test.cjs` fallisce;
`node .claude/routing/quality-receipt.cjs check .icm/regole-ask/01_codice --tests tests/rtk-autonomo.test.cjs`
fallisce.

## Casi limite
`permissions.ask` assente: nessuna chiave creata. `ask` non lista: errore di `ruleList`. Regola
utente identica a una nuova `X*)`: resta una sola volta (unione esistente senza duplicati).
`CLAUDE_CONFIG_DIR` impostato: il messaggio nomina quel percorso utente. Hook con `args`: decide
solo `isArgsRtkHook`, così l'hook del kit (`node` con `gateguard-rtk.cjs`) non è autonomo. Casi di T6
veri e falsi esattamente come nell'emendamento. Seconda installazione: nessun cambio.

## Criterio di arresto
Fermati quando i test mirati passano, CRAP<10 sulle funzioni toccate (salvo debito già presente),
mutanti uccisi o motivati come equivalenti e handoff scritto. Se servisse cambiare
`tests/routing.test.cjs` (per esempio l'asserzione `/hook RTK autonomi/` a :644) o il corpo di
`install`, o cambiare il messaggio d'avvio di `sync-dependencies.cjs` o una riga di `prepareRtk`,
restituisci BLOCCATO.
