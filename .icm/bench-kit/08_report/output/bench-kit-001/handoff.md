# Handoff 08_report: report, verdetto e note di lettura (bench-kit-001)

## Esito
- Report, verdetto, sezione generata e note di lettura scritti. `report --verify` esce con codice 0.

## Comando eseguito
- `node tools/caronte-bench/bench.cjs report --in .icm/bench-kit/07_misura/output/bench-kit-001/results.json --protocol .icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json --out-dir .icm/bench-kit/08_report/output/bench-kit-001`: codice 0.
- File generati: report.md, verdict.json, doc-section.md, e sezione aggiunta a doc/14-Benchmark.md.
- Poi: aggiunta della sezione `## Note di lettura (bench-kit-001)` in fondo a doc/14-Benchmark.md, subito dopo la sezione generata. Il titolo è di secondo livello, così resta fuori dal blocco gestito dallo script.
- `node tools/caronte-bench/bench.cjs report --verify --in ... --protocol ... --out-dir ...`: codice 0.

## Verdetti (copiati da verdict.json)
- C-A: veto (etichetta: verdetto). Motivo: `veto: correttezza sotto la soglia (-12.5)`.
- B-A: non dimostrato (etichetta: verdetto). Motivi: `piu-costo-piu-qualita: costo oltre il limite o non valido`; `stessa-qualita-migliore: ne correttezza con IC sopra 0 ne costo con IC sotto 0`.
- B-C: stessa-qualita-migliore (etichetta: indicazione, 5 lavori leggeri). Motivo: `correttezza o costo migliorano con IC che esclude zero`.
- Controllo di rumore B-C su T5, T7, T8: riportato senza verdetto.
- Protocollo: sha256 9ac127f98b934ffb2d15cb48ef91322ed1b1495135b02690a72ab864ebf553d2.

## Limiti statistici
- 8 coppie per C-A e per B-A.
- 5 coppie per B-C: l'esito è solo un'indicazione.
- Intervallo della correttezza C-A: da -31,25 a 0; il veto scatta sulla stima puntuale, fissata prima della misura.

## Limiti di equità e del kit (dall'handoff 07)
- Due sessioni di C non riuscite (C-T6-r2, C-T8-r2), contate come insuccessi. "Sessioni fallite: 0" indica solo le interruzioni tecniche.
- Appunti in /tmp visibili tra alcune sessioni.
- Permessi rtk e di qualità aggiunti dal banco solo a B e C.
- 8 lavori TypeScript, 2 prove ciascuno.
- Limiti del kit: `delivery.cjs` rifiuta i test `.ts` con runner node; l'installazione non copia `tools/ub-quality` né `docs/Caronte_Autopilota.md`; l'installatore non concede permessi rtk.
- Effetto soffitto: A risolve 16 lavori su 16.

## Esito di --verify
- Codice 0, dopo il passaggio del titolo delle note a secondo livello (`## Note di lettura`). Il blocco precedente, con titolo di terzo livello, dava codice 7 perché lo script rimuoveva le note dal blocco gestito; quel risultato è superato.
