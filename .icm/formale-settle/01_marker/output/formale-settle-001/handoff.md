# Handoff 01_marker (formale-settle-001)

## Esito
Completata. In `.claude/routing/light-path.cjs` i marker del debito sono validati per schema (readMarker, MARKER_SHAPE, markerState). Un marker malformato non chiude il debito: il debito resta aperto e `status` riporta «<id>/<nome>: marker malformato (<motivo>); il debito non è considerato chiuso.». Un settled v1 ben formato resta una chiusura storica. R3b è `corretto` in findings.json.

## Criteri coperti
- R3b: un settled.json non JSON non fa sparire il debito (tests/formal-baseline-routing.test.cjs).
- F11 T24: marker malformati (quality-ok, void, superseded, settled v1 e v2, ogni campo, versione, scope, transferred), settled v1 storico (tests/light-path.test.cjs, titoli in formal/properties.json).
- previous-files.json: sidebarHashes con l'hash precedente di light-path.cjs (27589a77...c270c96).

## Log azioni e motivi
- Marker validati per schema, non solo per esistenza: un file illeggibile o con campi errati altrimenti chiuderebbe il debito per errore.
- Marker malformato = debito aperto, con il motivo in `status`, così il problema è visibile.
- Una sola chiamata git per radice, per non moltiplicare i processi nel calcolo dello stato.
- Il codice di light-path.cjs è scritto dall'orchestratore perché `.claude/routing` è riservato al coordinatore; i test sono di implementazione-sonnet.
- Handoff completato da implementazione-haiku dopo l'arresto al limite di turni del worker precedente.

- Test del settle in un file proprio (`tests/light-path-settle.test.cjs`) con gli aiuti comuni in `tests/helpers/light-lab.cjs`: i test mirati durano meno e il mutator può finire.
- Mutator: nessun mutante sopravvissuto o non coperto nelle funzioni modificate; crapper sotto 10.

## Duplicazioni
- `ca9f549bea1b`: `tests/helpers/light-lab.cjs` 32-35 e `tests/ptc-bench-real-cases.test.cjs` 14-17. Motivata: è un aiuto di quattro righe che crea la cartella e scrive un file di prova. Le due suite sono indipendenti; un modulo comune le legherebbe per così poco.

Dryer: 1 coppie toccate, 1 motivate, 111 non toccate, log 5afa10292e76
