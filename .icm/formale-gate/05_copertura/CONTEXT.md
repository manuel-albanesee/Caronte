# 05_copertura - properties.json, reporter dei test e giudizio del codice

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0` (base della ricevuta
di qualità). Precondizione: check valido di 01_modelli e 02_query (servono `formal/tla/cases.json` e
`formal/z3/expected.json`). Comandi dalla root. Resto: `input/decisione.md` D6, D7, D8, D11, D14-D16.

## API (decisione.md righe 51-54)
- `formal/test-reporter.cjs`: `module.exports = async function* (source)` emette una riga JSON per test di
  livello 0 (`event.data.nesting === 0`, eventi `test:pass`/`test:fail`): `{file, name, status}` con status
  `pass|fail|skip|todo` (skip e todo da `data.skip`/`data.todo`). `module.exports.toRecord(event, root)` pura:
  `file` relativo a `root` (default `process.cwd()`) con `\` normalizzato in `/`; null per i livelli annidati.
- `formal/lib/coverage.cjs` (puro):
  - `validateProperties(props, cases, queries, findings) -> string[]`; `cases` array di cases.json,
    `queries` array di expected.json, `findings` array del registro. Errori (D11, D7, D14): version 1 e registry;
    ogni proprietà con titolo, `tlc.{regge,mutanti,raggiungibilita}` array, `z3` booleano, `casi` oggetto di
    array `{file, test, difetto?}`; caso TLC ignoto; caso di cases.json senza proprietà (orfano); query la cui
    `property` non è una proprietà con `z3: true` (orfana); proprietà `z3: true` senza query; difetto non nel
    registro; titolo che inizia con `<id>:` di un id del registro e `difetto` assente o diverso; voce duplicata.
  - `indexResults(lines) -> {index: Map, errors}`: `lines` array di stringhe JSON del reporter; chiave
    `JSON.stringify([file, name])`; errori per riga non JSON, campi mancanti, chiave duplicata.
  - `judgeCode(prop, index, findings) -> {coperti, mancanti, aperti, saltati, falliti, assenti}`: caso coperto se
    almeno una voce ha record `pass` e difetto assente o `corretto` (D7); `mancanti` i casi non coperti;
    `aperti` gli id dei difetti `aperto` con `proprieta` uguale all'id della proprietà o citati in un suo caso (D15:
    R6b conta per F02 e F07); `saltati`, `falliti`, `assenti` stringhe `<file> :: <test>`.
  - `propertyStatus({modello, mutanti, codice}, strict) -> {stato, fatale, motivi}`: `verificata` solo con
    `modello.ok`, `mutanti.ok` e tutte le liste di codice vuote salvo `coperti`. `fatale` con modello o mutanti
    non ok, test falliti o assenti; con `strict` anche mancanti, saltati, aperti (D8). `motivi` come
    `T04 senza test`, `difetto aperto R1`, `test saltato: <f> :: <t>` (riga 59).
- `formal/properties.json`: forma e tabella righe 65-82, copertura iniziale riga 82 con i titoli esatti dei test
  baseline (`tests/formal-baseline-*.test.cjs`, R1..R7c). Ogni id del registro citato una volta.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD. L'orchestratore produce `output/quality.json` e
`output/review.json` (crapper, dryer, mutator su coverage.cjs e test-reporter.cjs con `tests/formal-coverage.test.cjs`).

## File esatti
Leggere solo: `input/decisione.md` righe 6-21, 51-54, 59, 65-82, 90; `formal/tla/cases.json`;
`formal/z3/expected.json` (solo i campi id e property); `tests/fixtures/formal/findings.json`; righe `test('R...`
di `tests/formal-baseline-routing.test.cjs` e `tests/formal-baseline-tools.test.cjs` (grep);
`tests/helpers/formal-lab.cjs` (solo esempio di ambiente pulito, non modificarlo).
Scrivere: `formal/lib/coverage.cjs`, `formal/test-reporter.cjs`, `formal/properties.json`,
`tests/formal-coverage.test.cjs`, handoff `.icm/formale-gate/05_copertura/output/formale-gate-001/handoff.md`
(log azioni e motivi, riga `Dryer: ...`). Non toccare il registro né i test baseline (D15).

## Test da scrivere (almeno 10, riga 90)
properties.json reale valido; caso orfano, query orfana, difetto diverso dal titolo o assente, duplicati;
toRecord su test annidato, skip, todo, percorso Windows; judgeCode in tutti gli stati; propertyStatus con e senza strict.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; export richiesti; `validateProperties` sul file reale `[]`; tabella F01-F11 e copertura
  iniziale esatte; ogni titolo citato inizia con `<difetto>: `;
- `node --test --test-reporter=./formal/test-reporter.cjs --test-reporter-destination=<tmp> <due baseline>`:
  exit 0, record conformi, `indexResults(...).errors` vuoto, ogni test citato `pass`;
- `node --test --test-reporter=tap tests/formal-coverage.test.cjs`: fail 0, skipped 0, pass >= 10;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-gate/05_copertura --tests tests/formal-coverage.test.cjs`.

## Casi limite
Reporter con percorso relativo e cwd root (Windows); `NODE_TEST_CONTEXT` tolto dall'ambiente dei figli nei test (D6).

## Criterio di arresto
Fermarsi quando i test mirati passano (verify:
`node -e "const s=require('./.icm/formale-gate/run.json').stages[4];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
