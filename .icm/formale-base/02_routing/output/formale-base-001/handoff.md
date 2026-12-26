# Handoff 02_routing

## Esito
Creato `tests/formal-baseline-routing.test.cjs` con cinque test `knownDefect` (R1, R2a, R2b, R3a, R3b).
Tutti riproducono il difetto sulla base 6ed33f2; nessun adattamento della proprieta. Nessun commit,
nessuna ricevuta di qualita (D10: file sotto `tests/`).

## Log azioni e motivi
- Letti contratto, helper, delivery.cjs, light-path.cjs, icm.cjs e fixture di tests/light-path.test.cjs.
- Fixture `plan`, `auth`, `ev`, `active` dentro il file, su root da `gitRepo(t)`; il debito light-path
  usa una repo con src/a.js, src/b.js, tests/a.test.cjs e tool finti in una directory accanto alla root.
- Le precondizioni usano `assert` (impianto rotto = errore, non difetto); le proprieta usano `check`.
- Un solo processo, nessun child_process (icm.check lo avvia internamente), nessuna attesa.
- Controprova: con tutti gli id in stato `corretto` (registro temporaneo, copia fuori dal repo) i cinque test
  falliscono ciascuno con il proprio messaggio di violazione.

## Scenari ed esito
- R1: plan+authorize; durante la lettura di active.json da parte di A, enforceWorker di B. Ammessi entrambi: violazione.
- R2a: OLD ammesso, review, nuovo piano sullo stesso file: OLD ammesso e NEW negato: violazione. Il test chiede l'opposto per entrambi.
- R2b: review+plan+authorize nella finestra di lettura di OLD: active.json torna alla delega A chiusa: violazione.
- R3a: verify finto `-e '// quality-receipt.cjs check'`; settle non lancia e scrive settled.json: violazione.
- R3b: settled.json = `non json`: debt() torna null: violazione.

## Test
`node --test tests/formal-baseline-routing.test.cjs`: 5 pass, 0 fail, 0 skipped.
