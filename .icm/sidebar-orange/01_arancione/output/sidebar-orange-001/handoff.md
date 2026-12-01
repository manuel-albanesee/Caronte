# Handoff 01_arancione

File modificati: `.claude/skills/caronte-panel/hooks/view.js`, `tests/panel.test.cjs`.

Modifiche in view.js: riga 1 conclusa e intestazione espansa usano `color` di stato; riga espansa `Costo stim.` ora `rich([['Costo stim.  ', ink], [importo, orange]])`.

| Criterio | Esito | Prova | Vincolo aperto |
|---|---|---|---|
| c1 | soddisfatto | test "card colors": orange solo `$0,022` in conclusa e attiva | nessuno |
| c2 | soddisfatto | stesso test: header conclusa `#A8EAA2`; espansa attiva non arancione | nessuno |
| c3 | soddisfatto | stesso test: segmenti `Costo stim.  ` ink + `$0,022` orange; unico nodo arancione dell'espansa | nessuno |
| c4 | soddisfatto | gli altri 16 test passano, nessun cambio a layout/altezze | nessuno |

Asserzioni modificate: `header.children[0].color` da orange a `#A8EAA2` (riga 1 conclusa torna al colore di stato); la ricerca di `Costo stim.` tutto arancione sostituita dalla verifica a due segmenti.

Test: `delivery.cjs check` non eseguito, non ritentato come da brief; eseguito `node --test tests/panel.test.cjs`: 17 test, 17 pass, 0 fail. Suite completa non eseguita.
