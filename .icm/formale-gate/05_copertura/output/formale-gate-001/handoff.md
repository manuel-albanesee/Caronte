# Handoff 05_copertura

## Azioni e motivi
- `formal/lib/coverage.cjs`: funzioni pure piccole (validateProperties, indexResults, judgeCode, propertyStatus). judgeCode legge l'id della proprieta' da `prop.id` (il chiamante passa `{id, ...prop}`) per confrontarlo con `proprieta` del registro (D15).
- `formal/test-reporter.cjs`: async generator + `toRecord` pura (solo nesting 0, skip/todo da data, percorso posix relativo).
- `formal/properties.json`: tabella F01-F11 e copertura iniziale R1..R7c, generata dai titoli esatti dei test baseline; `validateProperties` restituisce `[]`.
- `tests/formal-coverage.test.cjs`: 14 test, incluso un figlio reale con `NODE_TEST_CONTEXT` tolto (D6).
- Non toccati registro, test baseline, judge.cjs, pool.cjs.
- Motivi aggiuntivi di propertyStatus oltre al contratto: `test fallito: ...`, `test assente: ...`, `modello non ok`, `mutanti non ok`.

## Qualità (orchestratore)
Dryer: 0 coppie toccate, 0 motivate, 104 non toccate, log ec632946a61b
- Crapper sotto 10, mutator senza sopravvissuti.
