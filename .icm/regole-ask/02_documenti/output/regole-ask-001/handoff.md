# Handoff 02_documenti, regole-ask-001

Esito: sezione aggiunta in CHANGELOG.md, prima di «Requisiti con versione». Base e992ff9.

## File toccati
- `CHANGELOG.md`: nuova prima sezione «Regole di conferma e hook RTK autonomi» con 6 punti. Le sezioni esistenti non sono cambiate.
- `.icm/regole-ask/02_documenti/output/regole-ask-001/handoff.md`: questo file.

## Motivi
- Il changelog documenta le regole `apply*`, la migrazione di `.claude/settings.local.json`, il messaggio RTK con i file coinvolti e il riconoscimento dell'hook con variabile (D7).
- Limiti dichiarati: PowerShell non provato, variabile senza rtk non riconosciuta, avviso di avvio senza nome del file.

## Controlli
- Nessun codice modificato: crapper e mutator non si applicano.
- Nessun commit.
- Test: vedi esito nel report del worker (`node --test tests/regole-sviluppo.test.cjs`).
