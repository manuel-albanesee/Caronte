# Handoff 03_metrics

## Aggiunto
- `ub-quality.cjs`: `withMetricsDir` (+ `prepareMetrics`, `resumeMetrics`, `markMetrics`, `isMarked`, `isDir`, `parkMetrics`, `finishMetrics`, `attempt`, `warnMetrics`), agganciata solo in `cmdRun` dopo preflight e describePlan, `deps.fs` iniettabile (default `fs`).
- `tests/ub-quality-metrics.test.cjs`: 23 test per M1-M12 (M9 con git reale, saltato su win32).
- `previous-files.json`: hash di HEAD 7a95f68f... aggiunto alla lista di ub-quality.cjs. `CHANGELOG.md`: una riga.

## Motivi
- Proprieta' decisa una volta all'avvio (assente o marcatore identico); la cartella dell'utente non genera avvisi ne' modifiche.
- Errori di preparazione e di parcheggio catturati con `attempt`: un solo avviso con codice, esito invariato.
- Il test M8 con rm fallito simula l'eliminazione parziale (marcatore rimosso e poi riscritto).

## Mutanti e qualita'
Non eseguiti dal worker (spettano all'orchestratore). Equivalenze: nessuna. Semplificati `mkdirSync(dir)` (senza recursive) e `warnMetrics` (solo `e.code`).
- Prova del coordinatore: crapper, dryer e mutator veri in un progetto temporaneo, due esecuzioni, root senza .metrics, git status vuoto, dati in .caronte/.metrics.
