# Fase 01_test: due test indipendenti dalla velocità della macchina

Comandi dalla root. Percorsi in backtick relativi alla root. Decisione di riferimento (decisione-opus, base Git `dba7286`): [../input/decisione.md](../input/decisione.md). Seguila senza contraddirla; dove questo contratto è più preciso, vale il contratto.

## Obiettivo
Due test falliscono su macchine lente perché misurano tempo reale. Nella PR 72 (windows-latest, Node 24) «F01 T03: 50 giri a due processi» (`tests/grant-concurrency.test.cjs`, circa riga 363) ha impiegato 71227 ms contro un limite di 60 s. In «F08 T07: costo di una registrazione» (`tests/inflight.test.cjs`, circa riga 333) la mediana è stata 254 ms contro 100 ms. La fase sostituisce i due limiti di tempo con conteggi deterministici delle operazioni costose: fsync, rename, link, attese su `Atomics.wait` con i ms richiesti, `spawnSync`. I test devono così restare verdi su un disco lento e diventare rossi se il codice fa più lavoro del dovuto.

## Input
- `.icm/tempi-test/input/decisione.md`: piano T1 e T2, criteri 1-7 e schizzo dei contatori nei figli.
- `.claude/routing/state.cjs`, in sola lettura: `writeSynced` (fsync), `pause`/`sleep` (attese di 10-40 ms), `acquire`/`tryLink` (lock), `LOCK_WAIT_MS`, `TRANSIENT`, `JOURNAL_LIMIT` (compattazione del journal).
- `formal/properties.json`, in sola lettura: proprietà F01 T03 e F08 T07 coperte dai due test.
- Si possono leggere anche `tests/helpers/formal-lab.cjs` e gli altri test. Non sono input della fase e non si modificano.

## Output (uniche scritture ammesse)
Worker `implementazione-sonnet` (classe `sviluppo`):
- `tests/inflight.test.cjs`
- `tests/grant-concurrency.test.cjs`

A fine fase, l'orchestratore o il worker scrive:
- `.icm/tempi-test/01_test/output/tempi-test-001/handoff.md`

Nessun altro file. Non si modifica codice di produzione: `.claude/routing/*` e in particolare `state.cjs` restano byte per byte uguali a `dba7286`. Non si modificano `.claude/hooks/*`, gli helper in `tests/helpers/*`, gli altri test o `CHANGELOG.md`. Nessuna voce di CHANGELOG.

## Requisiti
1. **T2, «F08 T07: costo di una registrazione».**
   - Elimina `process.hrtime` e la mediana sui tempi.
   - Conta le chiamate a `fs.fsyncSync`, `fs.renameSync`, `fs.linkSync`, `Atomics.wait` (registrando i ms richiesti, quarto argomento) e `child_process.spawnSync`. `state.cjs` destruttura `spawnSync` alla riga 4, quindi dopo la sostituzione serve un `require` fresco di `state.cjs`: elimina la voce da `require.cache` e ripristinala dopo.
   - Su 50 `begin` verifica:
     - esattamente 1 fsync per ciascun `begin`;
     - mediana per `begin` di rename = 1, link = 1 e attese = 0;
     - `spawnSync` = 0;
     - `inFlight` = 50, con l'asserzione attuale mantenuta.
   - Nello stesso test aggiungi una contesa deterministica. Con l'helper `busy(dir)`, che crea un `active.lock` di un altro processo vivo, `begin` deve rispondere `FV_BUSY`. Verifica inoltre:
     - almeno 1 attesa;
     - ogni attesa richiesta compresa tra 10 e 40 ms;
     - `active.lock` invariato (stesso contenuto).
2. **T1, «F01 T03: 50 giri a due processi».**
   - Rimuovi `started` e l'asserzione sulla durata. Nel blocco del test non devono restare `Date.now`, `process.hrtime` né `performance.now`.
   - Nel template `STRESS`, dopo `gate()`, i figli contano:
     - waits, minMs e maxMs (ms richiesti a `Atomics.wait`);
     - i fallimenti di link/rename con `EEXIST`, `EPERM`, `EBUSY` o `EACCES`;
     - fsync;
     - linkOk;
     - busy.
     
     Riportano tutti i conteggi nel campo `cost` della risposta. La scadenza della barriera nel figlio (i due `Date.now` già presenti in `STRESS`) può restare; non aggiungere altre misure di tempo.
   - Il padre verifica a ogni passo:
     - waits <= fallimenti;
     - se waits > 0, allora minMs >= 10 e maxMs <= 40;
     - fsync dello sconfitto = 0;
     - fsync del vincitore = costante per passo (authorize, bind).
   - Nel passo count verifica:
     - linkOk = 300 per figlio;
     - fsync = 0;
     - contatore = 600, con l'asserzione attuale mantenuta.
   - Le costanti di fsync del vincitore vanno misurate su `dba7286`. Il codice di produzione è invariato, quindi basta il working tree. Scrivile come letterali, con un commento che indichi passo e origine della misura.
   - Verifica che durante i 50 giri non avvenga nessuna compattazione del journal (`JOURNAL_LIMIT`); scegli il segnale osservabile e motivalo nell'handoff.
3. **Invarianti per entrambi i file.**
   - I titoli dei test di primo livello restano identici e nello stesso ordine.
   - Nessun `.skip(`, `.only(`, `.todo(`, `skip:`, `only:` o `todo:` aggiunto, nemmeno in commenti o stringhe.
   - Ogni riga `assert.` attuale dei due test, tranne i due limiti di tempo (`times[24] < 100` e `Date.now() - started < 60000`), resta testualmente presente nel blocco del suo test. La verifica confronta il testo senza spazi; modifica solo ciò che le sta intorno.
   - I metodi sostituiti (`fs.*`, `Atomics.wait`, `child_process.spawnSync`, voce di `require.cache`) vanno ripristinati in `finally` o `t.after`, anche se il test fallisce.
4. **Mutanti.** La verifica li applica a `state.cjs` in una copia temporanea del repository. Il worker deve garantire che vengano uccisi da un'asserzione, non da un errore di caricamento o da un timeout:
   - M1, `fs.fsyncSync(fd);` diventa `fs.fsyncSync(fd); fs.fsyncSync(fd);`: rossi T1 e T2.
   - M2, `sleep(10 + Math.floor(Math.random() * 31))` diventa `sleep(100 + ...)`: rosso T2.
   - M3, `const code = tryLink(temp, lock);` diventa `pause(); const code = tryLink(temp, lock);`: rossi T1 e T2.
   
   Il worker può provarli a mano in una copia temporanea fuori dal repository, cancellata al termine. Non deve mai modificare il vero `state.cjs`.
5. **Disco lento.** I due test restano verdi con un preload che aggiunge tempo reale prima di ogni `fs.fsyncSync`, senza passare dall'`Atomics.wait` contato dal test: 150 ms per T2, 20 ms per T1, anche nei processi figli tramite `NODE_OPTIONS`. I figli di `fork` ereditano l'ambiente: non azzerare `NODE_OPTIONS` nei figli.

## Test mirati
`node --test tests/inflight.test.cjs tests/grant-concurrency.test.cjs`

Per iterare su un solo test: `node --test --test-name-pattern="^F01 T03: 50 giri a due processi$" tests/grant-concurrency.test.cjs` e `node --test --test-name-pattern="^F08 T07: costo di una registrazione$" tests/inflight.test.cjs`.

Il worker esegue solo questi comandi, non la suite completa.

## Qualità ub-mode
Crapper e mutator sono esentati. La fase cambia solo due file di test e nessun codice di produzione, quindi non ci sono funzioni di produzione su cui misurare il CRAP né mutanti del codice toccato. In cambio, la verifica applica a mano i mutanti M1, M2 e M3 su `state.cjs` e richiede che i test li uccidano con un'asserzione. Se la fase toccasse codice di produzione, l'esenzione decade e la fase va ripianificata. Dryer resta un criterio di revisione per la duplicazione tra i contatori di T1 e T2; la riga `Dryer:` va nell'handoff.

## Handoff
`.icm/tempi-test/01_test/output/tempi-test-001/handoff.md`, almeno 300 caratteri. Deve contenere:
- azioni e motivi (Keep a Log);
- le costanti di fsync misurate per authorize e bind, con il comando della misura;
- il segnale scelto per escludere la compattazione del journal;
- l'esito dei mutanti M1, M2 e M3 se provati a mano;
- i comandi di test eseguiti e il loro esito;
- la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Verifica (manifest)
`node -e <script>` dichiarato in `.icm/tempi-test/run.json`, timeout 600000 ms, durata attesa circa un minuto. Lavora con al massimo 3 processi `node --test` contemporanei, con TAP e senza `NODE_OPTIONS` o `NODE_TEST_CONTEXT` ereditati. Usa una sola cartella temporanea, sempre rimossa, anche in caso di errore o segnale. Fallisce se:
- `.claude/routing/state.cjs` differisce da `git show dba7286:.claude/routing/state.cjs`;
- i titoli di primo livello di uno dei due file differiscono da `dba7286`, o sono stati aggiunti skip/only/todo;
- nel blocco di T1 o di T2 compaiono `process.hrtime`, `Date.now` o `performance.now`, oppure in `STRESS` i `Date.now` superano i 2 di `dba7286` o compaiono hrtime/performance.now, oppure fuori da T1 e `STRESS` i `Date.now` di `tests/grant-concurrency.test.cjs` aumentano o in `tests/inflight.test.cjs` compaiono misure di tempo;
- manca una delle asserzioni attuali dei due test, esclusi i due limiti di tempo;
- l'handoff manca o è più corto di 300 caratteri;
- uno dei due file intero è rosso;
- T1 o T2 non è verde 3 volte di fila;
- T2 è rosso con 150 ms reali aggiunti a ogni `fs.fsyncSync`, o T1 è rosso con 20 ms aggiunti anche nei figli (almeno 3 processi con il ritardo applicato: il processo del test e i due figli di `fork`, raggiunti perché il preload si aggiunge a `process.execArgv`);
- la copia temporanea senza mutanti è rossa;
- M1 o M3 lasciano verde T1 o T2, oppure M2 lascia verde T2;
- un mutante fa fallire il test senza un'asserzione (`ERR_ASSERTION`/`AssertionError`), per errore di caricamento o per timeout.
