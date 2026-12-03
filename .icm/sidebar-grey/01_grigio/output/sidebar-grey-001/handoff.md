# Handoff 01_grigio (REVIEW_ID 8f6c6c6d-a6d6-4922-9a4f-3620848cbdf6)

File modificati: `.claude/skills/caronte-panel/hooks/view.js`, `tests/panel.test.cjs`.

| Criterio | Esito | Prova (test) | Vincolo aperto |
|---|---|---|---|
| c1 | soddisfatto | "card colors..." (compatta), "completed headers are light grey..." (espansa) | nessuno |
| c2 | soddisfatto | "completed headers..." (failed rosso #FF9B99 compatta/espansa); attiva invariata in "card colors..." | nessuno |
| c3 | soddisfatto | "card colors..." (importo arancione, In/Out slate, riga costo, layout 2 righe+separatore) | nessuno |
| c4 | soddisfatto | "completed headers..." (barra a 22 e 60 colonne, compressa ed espansa, senza progress `────────── —`) | nessuno |
| c5 | soddisfatto | "completed headers..." (66% e 100% arancione; schede concluse senza barra) | nessuno |

Asserzioni modificate:
- "card colors": header conclusa `#A8EAA2` -> `#9EB5C2` (righe 380 e 400), per decisione 1.
- "card colors": le arancioni della scheda attiva ora sono `['────────── —', '$0,022']` (barra + importo), per decisione 5.
- test checkpoint: `/Avanzamento —/` -> `/─{10} —/` (2 occorrenze), per decisione 4.
- Nuovo test "completed headers are light grey, failed stay red, and the progress bar is always orange on active cards".

Modifiche view.js: `color` = `muted` se completed; barra sempre arancione; barra espansa ora mostrata per ogni scheda attiva anche senza progress; senza progress `────────── —`.

Test: `node --test tests/panel.test.cjs` -> 18 pass, 0 fail. `delivery.cjs check` e suite completa non eseguiti.
