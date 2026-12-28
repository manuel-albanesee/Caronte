# Fase 01_test: T04 stabile con git lento

Comandi dalla root. Percorsi in backtick relativi alla root. Decisione di riferimento (decisione-opus, base Git `6ec294a`): [../input/decisione.md](../input/decisione.md). Seguila; dove questo contratto è più preciso, vale il contratto.

## Obiettivo
«F01 T04: due piani nello stesso worktree, una sola delega» (`tests/grant-concurrency.test.cjs`) fallisce a volte su macchine lente. `delivery.authorize` esegue git (`spawnSync`) mentre tiene il lock di stato. Se git è lento, il vincitore tiene il lock oltre `LOCK_WAIT_MS` (1000 ms, `state.cjs` riga 12). Lo sconfitto riceve allora `FV_BUSY` («occupato da un altro processo») invece del messaggio che corrisponde a `/Chiudi la delega/`. La correzione sta solo nel template `CHILD`: se `authorize` risponde `FV_BUSY`, il figlio riprova, per un massimo di 8 tentativi in tutto.

## Input
- `.icm/due-piani-test/input/decisione.md`: criteri 1-5.
- `.claude/routing/state.cjs` e `.claude/routing/delivery.cjs`, in sola lettura: lock, `FV_BUSY`, `authorize`.

## Output (uniche scritture ammesse)
Worker `implementazione-haiku` (classe `sviluppo`):
- `tests/grant-concurrency.test.cjs`, e solo dentro il template `CHILD` (da `` const CHILD = ` `` alla chiusura `` `; ``).

A fine fase, l'orchestratore o il worker scrive:
- `.icm/due-piani-test/01_test/output/due-piani-test-001/handoff.md`

Nessun altro file. Il codice di produzione (`.claude/routing/*`), `tests/helpers/*` e `CHANGELOG.md` non si toccano. Nessuna voce di CHANGELOG.

## Requisiti
1. Nel `CHILD`, solo per `op === 'authorize'` e solo per errori con `code === 'FV_BUSY'`, riprova la chiamata. Il limite è 8 chiamate in tutto. Fra un tentativo e l'altro usa il `sleep` già presente (`Atomics.wait`). Se anche l'ottavo tentativo dà `FV_BUSY`, il figlio restituisce quell'errore come oggi.
2. Qualunque altro errore, anche senza `code`, interrompe subito la riprova e si restituisce come oggi.
3. La riga `if (op === 'enforce') delivery.enforceWorker(root, data);` resta testualmente uguale; la verifica la confronta senza spazi. `enforceWorker` resta l'unica chiamata nel `CHILD` e fa un solo tentativo.
4. Il file fuori dal `CHILD` resta byte per byte uguale a `6ec294a`, quindi anche i titoli e le righe `assert.`. Il template interpola ancora solo `${CRASH_EXIT}` e `${WAIT_MS}`. Nel `CHILD` non si aggiungono `Date.now` (oggi sono 2), `process.hrtime` né `performance.now`.
5. Il budget di `authorize` è idempotente (`budget.cjs:59`): ripetere la chiamata è sicuro. Un lock orfano dà ancora `FV_BUSY` dopo 8 tentativi.

## Test mirati
`node --test --test-name-pattern="^F01 T04: due piani nello stesso worktree, una sola delega$" tests/grant-concurrency.test.cjs` e poi `node --test tests/grant-concurrency.test.cjs`. Il worker esegue solo questi comandi, non la suite completa.

## Qualità ub-mode
Crapper e mutator sono esentati perché la fase cambia solo un file di test e nessun codice di produzione: non c'è CRAP da misurare né codice toccato da mutare. In cambio, la verifica applica a `state.cjs`, in una copia temporanea, il mutante della decisione (criterio 4): `if (!mine) throw Error(...)` diventa `if (false) ...`. Il mutante deve essere ucciso da `assert.match`. La riga `Dryer:` va comunque nell'handoff.

## Handoff
Almeno 300 caratteri. Deve contenere azioni e motivi (Keep a Log), i comandi di test eseguiti con il loro esito e la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Verifica (manifest)
`node -e <script>` in `.icm/due-piani-test/run.json`, timeout 600000 ms, durata di circa un minuto. Esegue al massimo 3 processi `node --test` alla volta, con TAP. Usa una sola cartella temporanea, sempre rimossa. Fallisce se:
- un file di codice o `CHANGELOG.md` fuori da `.icm/` differisce da `6ec294a`, a parte `tests/grant-concurrency.test.cjs`;
- il file cambia fuori dal `CHILD`, o non vale il requisito 3 o il requisito 4;
- il `CHILD` valutato con un `delivery.cjs` finto non dà questi esiti:
  - `FV_BUSY` persistente: 8 chiamate, poi `FV_BUSY`;
  - due `FV_BUSY` e poi riuscita: 3 chiamate, `ok`;
  - errore senza codice: 1 chiamata;
  - `FV_CONFLICT`: 1 chiamata;
  - `enforce` con `FV_BUSY`: 1 chiamata;
- T04 non è verde 3 volte di fila con un preload che aggiunge 450 ms reali a ogni `spawnSync` e raggiunge almeno 3 processi (il test e i due figli);
- su una copia con il file di `6ec294a`, lo stesso preload non fa fallire T04 con «occupato da un altro processo» in 3 tentativi;
- il file intero è rosso;
- il mutante, a velocità normale o con il preload, lascia verde T04, oppure lo fa fallire senza «did not match» o con `FV_BUSY` nel messaggio;
- l'handoff manca o è più corto di 300 caratteri.
