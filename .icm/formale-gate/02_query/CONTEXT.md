# 02_query - porting in JavaScript delle 184 query Z3

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0` (base della
ricevuta di qualità). Nessuna precondizione. Comandi dalla root. Resto: `input/decisione.md` D3, D14, rischi.

## Obiettivo
Riscrivere in CommonJS il generatore `input/verify_smt.py` in modo che il testo di ogni query sia
identico byte per byte a quello salvato in origine (sha256 in `input/smt-results.json`).

## API
- `formal/z3/smt.cjs`: combinatori puri che producono testo SMT-LIB (stessi spazi, a capo, ordine
  delle dichiarazioni di verify_smt.py). Nessuna I/O.
- `formal/z3/queries.cjs`: `require('./smt.cjs')`; esporta `queries() -> [{id, property, kind, expected, text}]`,
  184 elementi nello stesso ordine di `input/smt-results.json`. `text` è il testo salvato: termina come
  il .smt2 originale e ha `(get-model)` solo quando `expected === 'sat'` (D3). sha256 calcolato su `text` utf8.
- `formal/z3/expected.json`: copia esatta di `input/smt-results.json` (array di {id, property, kind,
  expected, sha256}); si può copiare con `cp`.
- Nessun file `.smt2` sotto `formal/`. Gli originali in `/tmp/lab/zip/properties/smt/*.smt2` si possono
  leggere (sola lettura, fuori dal repository) per confrontare un testo che non torna: non copiarli.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD (ub-mode). Scrive solo i file sotto e l'handoff.
L'orchestratore produce `output/quality.json` e `output/review.json` (crapper, dryer, mutator su
smt.cjs e queries.cjs con `tests/formal-z3-queries.test.cjs`).

## File esatti
Leggere solo: `input/verify_smt.py` (intero, 360 righe, a blocchi); `input/smt-results.json` (prime righe e
conteggi); `input/decisione.md` righe 8, 19, 86, 103.
Scrivere: `formal/z3/smt.cjs`, `formal/z3/queries.cjs`, `formal/z3/expected.json`,
`tests/formal-z3-queries.test.cjs`, handoff `.icm/formale-gate/02_query/output/formale-gate-001/handoff.md`
(log azioni e motivi, riga `Dryer: ...` con le coppie motivate, query diverse se ce ne sono).

## Test da scrivere (almeno 6)
184 id unici; conteggi per kind 22 safety / 144 mutation / 17 nonvacuity / 1 boundary; ogni sha uguale a
expected.json; metadati uguali a expected.json nello stesso ordine; testo alterato di un carattere dà sha
diverso; combinatori di smt.cjs su input minimi (testo esatto); `(get-model)` solo per sat.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; expected.json deepStrictEqual a `input/smt-results.json`;
- queries.cjs richiede `./smt.cjs`; `queries()` restituisce 184 elementi con metadati e sha identici all'oracolo;
- nessun `.smt2` sotto formal/;
- `node --test --test-reporter=tap tests/formal-z3-queries.test.cjs` con env ripulito: exit 0, fail 0, skipped 0, pass >= 6;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-gate/02_query --tests tests/formal-z3-queries.test.cjs`.

## Casi limite
- Numeri e ordinamenti: riprodurre esattamente la formattazione Python (interi, negativi `(- n)`, ordine di
  dict/set come nel sorgente). Niente `\r\n`.
- Se dopo il confronto con gli originali qualche sha non torna: BLOCCATO con l'elenco degli id (D3).

## Criterio di arresto
Fermarsi quando i test mirati passano e tutti i 184 sha coincidono; il check di qualità lo lancia l'orchestratore
(verify: `node -e "const s=require('./.icm/formale-gate/run.json').stages[1];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
