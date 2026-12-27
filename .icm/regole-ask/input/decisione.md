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
