# Handoff 02_riepilogo: riepilogo del giro completo finale

## Cosa è scritto

- `docs/confronto-formale.md`: nuova sezione `## Giro completo finale` in coda, con tabella di 24 righe più Totale, test nuovi, equivalenti, copie tolte e rimaste, limiti. Le sezioni esistenti non cambiano.
- `CHANGELOG.md`: voce `## Giro completo finale della Software Factory` in cima, quattro punti.

## Da dove vengono i numeri

- Mutanti per file, totali, equivalenti e limiti: dati dall'orchestratore nel brief.
- Test nuovi, motivi degli equivalenti e copie tolte: `.icm/giro-finale-factory/01_test/output/giro-finale-factory-001/handoff.md`.
- Somme controllate: i 24 totali danno 2194; gli uccisi dai test esistenti danno 2178; i test nuovi 4; gli equivalenti 12; 2178 + 4 + 12 = 2194. Ogni riga somma al proprio totale.
- Nessuna misura nuova e nessun dato divergente tra brief e handoff 01.

Dryer: non applicato (solo documenti).

## Azioni e motivi

- Aggiunta la sezione in coda al file dei confronti, perché il contratto la vuole dopo `## Scelta di riuso nella delega`.
- Elencati anche i due file di sole tabelle (0 mutanti) con «nessun sopravvissuto», come chiede il contratto.
- Equivalenti raggruppati per file con una riga e il motivo ciascuno.
- Nessuna ricevuta di qualità: la fase non tocca codice.
