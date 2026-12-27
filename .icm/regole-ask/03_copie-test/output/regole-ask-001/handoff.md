# Handoff 03_copie-test, regole-ask-001

- `tests/auto-update.test.cjs`: `.claude/hooks/gateguard-rtk.cjs` aggiunto a `updaterFiles`.
- `tests/formal-doctor.test.cjs`: stesso file copiato da `copyKit`.
- Motivo: `rtk-setup.cjs` ora lo richiede. In un clone vero c'è sempre, in queste due copie parziali mancava (CI della PR 65).
- Nessuna asserzione cambiata, nessun test saltato. I test di auto-update prima erano saltati in locale per la storia Git mancante: ora il clone è completo e girano.
- Il worker si era fermato per una cartella `a.cjs/` nella radice del container, residuo ignorato da Git di un giro di dryer del 26/12 (solo un report vuoto): spostata fuori dal repository.
- Crapper e mutator non applicabili: cambia solo la preparazione dei test.
