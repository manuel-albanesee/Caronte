# Fatti: regole ask non rispettate e hook RTK autonomo senza file

Base: e992ff9 (origin/main). Origine: prova di manuel su Windows, Claude Code 2.1.358, 27/12/2026.

## Prova dell'effetto (27/12/2026, Claude Code 2.1.358 su Linux)
Sessione vera `claude -p` con un finto server API locale che chiede un comando Bash. Regola allow `Bash(node:*)`, una regola ask per volta. In `-p` una regola ask che scatta nega il comando.

| Regola ask | Comando | Esito |
|---|---|---|
| nessuna | node <assoluto>/delivery.cjs apply x | eseguito (controllo) |
| Bash(node *delivery.cjs apply:*) | node <assoluto>/delivery.cjs apply x | ESEGUITO senza conferma |
| Bash(node *delivery.cjs apply:*) | node <assoluto>/delivery.cjs apply | ESEGUITO senza conferma |
| Bash(node *delivery.cjs apply*) | con e senza argomento | chiede |
| Bash(node *delivery.cjs apply *) | con argomento | chiede |
| Bash(node *delivery.cjs apply *) | senza argomento | ESEGUITO senza conferma |
| Bash(node .claude/routing/delivery.cjs apply:*) | percorso relativo | chiede |

Conclusione: `*` interno insieme al suffisso `:*` è letterale. La forma giusta è `apply*`. Le regole PowerShell hanno la stessa forma secondo la documentazione, ma non sono state provate.

## Regole colpite (8)
- `.claude/settings.routing.example.json`, permissions.ask (6): `Bash(node *delivery.cjs apply:*)`, `Bash(node *caronte.cjs isolate enable:*)`, `Bash(node *caronte.cjs isolate disable:*)` e le stesse con `PowerShell(`.
- `rtk-permissions.cjs`, RTK_ASK (2): `Bash(rtk node *delivery.cjs apply:*)`, `Bash(rtk proxy node *delivery.cjs apply:*)`.
Le regole con percorso esatto e `:*` funzionano e non cambiano. `Bash(git *--ou*)` funziona.

## Progetti già installati
- `install.cjs:250-255` aggiunge le regole ask mancanti dell'esempio e non toglie mai le vecchie.
- `install.cjs:96-100` `syncRtkPermissions(settings, { configureRtk, status, automatic })` è chiamata sempre alla riga 266, dopo l'unione, da installazione e da aggiornamento automatico. Applica o toglie le regole RTK con `applyRtkPermissions`/`removeRtkPermissions` di `rtk-permissions.cjs`, che confrontano stringhe esatte. Una regola rinominata nel kit resta quindi nei settings vecchi.
- `install` ha complessità molto alta (debito noto): meglio non toccarne il corpo.
- Il file dei settings locale è `.claude/settings.local.json`. Le regole dell'utente non si toccano.
- `.claude/settings.routing.example.json` è un file distribuito: l'impronta sha256 della versione precedente va aggiunta in `previous-files.json`, `sidebarHashes`.

## Messaggio RTK
- `rtk-setup.cjs`, `prepareRtk`: `if ([project, userSettings, settings].some(hasBashHook)) throw Error('Sequenza GateGuard → RTK impossibile: controlla gli hook RTK autonomi nei settings utente e di progetto.')`.
- `project` viene da `.claude/settings.json` (install.cjs:172-174), `settings` da `.claude/settings.local.json`, `userSettings` da `readUserSettings(env, home)`: `<CLAUDE_CONFIG_DIR oppure home/.claude>/settings.json`.
- `userSettings === null` (file illeggibile) ha un errore proprio subito dopo e resta.
- `prepareRtk` è lunga: conviene una funzione piccola a parte.
- Test esistente: `tests/routing.test.cjs:644` pretende `/hook RTK autonomi/`, nessun file scritto, nessun comando eseguito. In quel test `userSettings` è iniettato e `home` è la cartella temporanea.
- `.claude/hooks/sync-dependencies.cjs:34` mostra all'avvio 'conflitto: hook RTK autonomo rilevato' senza file.

## Test esistenti
- `tests/rtk-allow.test.cjs:54-62` pretende gli elenchi esatti di RTK_ASK (6 regole); :77-103 unione e rimozione; usa `install`, `syncRtkPermissions`, helper `temporary`, `settingsOf`, `fakeRtk`, `withUser`.
- `tests/routing.test.cjs:602-620` unione di permissions.ask senza duplicati e seconda installazione senza cambi.
- `tests/routing.test.cjs` non funziona dentro il mutator: per il mutator servono test in un altro file (`tests/rtk-allow.test.cjs` o uno nuovo).

## Regole del repository
- Codice con CRAP<10, solo CommonJS, nessuna dipendenza nuova, messaggi in italiano. Nessun test saltato o indebolito. Mutator solo sulle funzioni toccate.
- Delibera di manuel: modifica in una sola PR, piccola.

## Aggiunta: secondo hook RTK di manuel (27/12/2026, 23:51)
Nei settings utente di manuel ci sono due hook, matcher Bash, type command, senza args:
- A: `R=$(command -v rtk 2>/dev/null || echo "$HOME/.headroom/bin/rtk"); if "$R" hook --help >/dev/null 2>&1; then exec "$R" hook claude; fi; exit 0`
- B: `rtk hook claude`
Provato: `hasBashHook` riconosce B e non riconosce A. Tolto solo B, l'installazione passerebbe e A farebbe riscrivere i comandi due volte.
- La stessa coppia di espressioni è copiata in `.claude/hooks/sync-dependencies.cjs` (`autonomous`, in `gateRtkStatus`), che quindi ha lo stesso buco. I due file non condividono codice: il secondo viene distribuito nei progetti, `rtk-setup.cjs` no.
- `sync-dependencies.cjs` richiede già `./gateguard-rtk.cjs`, distribuito, senza effetti quando è richiesto come modulo (`require.main`). Anche `install.cjs` richiede moduli da `.claude/`.
- `gateguard-rtk.cjs` e `sync-dependencies.cjs` sono distribuiti: cambiarli richiede l'impronta precedente in `sidebarHashes`.
- L'hook coordinatore del kit usa `args`, con `command: "node"`: non passa dalle espressioni sul testo.
- Headroom 0.46.0 (ultima su PyPI): non registra più hook RTK e il suo codice di pulizia (`context_tool_cleanup.py`) dice che le versioni vecchie lo facevano. La sua funzione `_references_managed_bin` dà False sul testo di A: non lo toglie e non lo riscrive. Il testo di A non è stato trovato nelle versioni 0.21.8, 0.25.0, 0.34.0, 0.36.4, 0.44.0, 0.46.0: chi lo ha scritto resta non provato.
