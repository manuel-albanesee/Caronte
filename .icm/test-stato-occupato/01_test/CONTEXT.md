# Fase 01_test: orologio virtuale nel test «stato occupato» di tests/autopilot-v2.test.cjs

Comandi dalla root. Percorsi in backtick relativi alla root; link relativi a questa cartella. Base Git: `dba7286`. Decisione vincolante: [../input/decisione.md](../input/decisione.md) (copia invariata della decisione di decisione-opus del 28/12/2026).

## Obiettivo
Il test «F10 T32: stato occupato: nessuna continuazione, comando rifiutato con messaggio, CLI esce 1» (circa riga 349 di `tests/autopilot-v2.test.cjs`) misura lo Stop con l'orologio reale (`Date.now() - started < 900`). Su Windows i processi Git lenti portano lo Stop oltre 900 ms e il test fallisce con «Stop attende poco» (CI delle PR 66 e 71) senza un difetto del prodotto. La fase sostituisce, nel solo test, `Date.now` e `Atomics.wait` con un orologio virtuale che misura soltanto l'attesa voluta da `acquire` (`.claude/routing/state.cjs`), e aggiunge le asserzioni che provano quell'attesa.

## Input (sola lettura)
- [../input/decisione.md](../input/decisione.md): scelta, criteri 1-9 e schizzo di `virtualClock`.
- [../../../.claude/routing/autopilot.cjs](../../../.claude/routing/autopilot.cjs): `STOP_WAIT_MS = 250`, `COMMAND_WAIT_MS = 1000`, `transact`, `onStop`, `onPrompt`, `main`.
- [../../../.claude/routing/state.cjs](../../../.claude/routing/state.cjs): `acquire` (scadenza con `Date.now`, attesa con `Atomics.wait` tramite `sleep`/`pause`).
- [../../../formal/properties.json](../../../formal/properties.json): cita il titolo del test (circa riga 1197), che quindi non cambia.
- `tests/autopilot-v2.test.cjs` è output; leggerlo è ammesso.

## Output (uniche scritture ammesse)
Worker `ecc-tdd-guide` (classe `regressione`), test-first:
- `tests/autopilot-v2.test.cjs`: helper `virtualClock(t, limit = 10000)` vicino a `cliStop` e corpo del test bersaglio. Nient'altro nel file.

Orchestratore o worker, a fine fase:
- `.icm/test-stato-occupato/01_test/output/test-stato-occupato-001/handoff.md`.

Nessun altro file: niente codice di produzione (`.claude/routing/*`, `.claude/hooks/*`, `install.cjs`), niente `formal/`, niente altri test, nessuna voce di CHANGELOG (il comportamento del prodotto non cambia).

## Requisiti (dalla decisione)
1. Titolo identico e stesso elenco, in ordine, dei titoli dei test di primo livello rispetto a `dba7286`. Nessun `.skip(`, `.only(`, `.todo(` né opzioni `skip:`/`only:`/`todo:`.
2. Restano tutte le asserzioni attuali del test: `deepEqual` di `onStop` con `{ systemMessage: 'Autopilota: stato occupato, nessuna continuazione.' }`; `assert.ok(<durata Stop> < 900, 'Stop attende poco')`; `deepEqual` di `onPrompt` con il messaggio «comando non eseguito»; `code` 1, `out` vuoto, una riga in `err` che inizia con «Autopilota NON fermato: »; `deepEqual(stateOf(root), before)`. Il nome della variabile del risultato CLI può cambiare (per esempio `c.r.code`), la forma delle asserzioni no.
3. Nuove asserzioni in ms virtuali: `stopMs >= 250`, `promptMs >= 1000`, `cliMs >= 1000`, `promptMs > stopMs`.
4. `virtualClock`: `Date.now` contatore; `Atomics.wait` avanza del timeout richiesto e ritorna `'timed-out'` senza dormire; timeout non finito o negativo e superamento del limite (10000 ms virtuali) lanciano errore, così un `acquire` che ignora la scadenza fallisce senza bloccarsi. Ripristino garantito con `try/finally` e `t.after`.
5. Il test passa 20 volte su 20 e passa con 250 ms di ritardo reale per ogni `spawnSync` (preload esterno che cattura `Atomics.wait` prima dell'helper).
6. Fallisce su «Stop attende poco» con `STOP_WAIT_MS = 1000`; fallisce per asserzione con `COMMAND_WAIT_MS = 250`, con la scadenza di `acquire` ignorata e con la scadenza già passata.
7. Gli altri test del file passano.

Test-first: prima aggiungi le asserzioni nuove e osserva l'esito con l'orologio reale, poi introduci `virtualClock`; riporta entrambi gli esiti nell'handoff.

## Test mirati
`node --test tests/autopilot-v2.test.cjs`. Il worker esegue solo questo file (anche con `--test-name-pattern` sul titolo e con copie temporanee fuori dal repository per i mutanti), non la suite completa.

## Qualità ub-mode
Esenzione da crapper e mutator: la fase cambia solo un file di test e nessun codice di produzione, quindi non ci sono funzioni di produzione su cui misurare CRAP né mutanti dello strumento da far girare sul codice toccato. In cambio il verify esegue a mano quattro mutanti mirati del codice di produzione in una copia temporanea (sotto). Se la fase finisse per toccare codice di produzione l'esenzione decade e la fase va ripianificata con `quality-receipt`.

## Handoff
`.icm/test-stato-occupato/01_test/output/test-stato-occupato-001/handoff.md`, almeno 300 caratteri, con: azioni e motivi (Keep a Log); esito delle asserzioni nuove con l'orologio reale e poi con quello virtuale; tabella dei quattro mutanti con esito e asserzione che li uccide; esito con il preload di 250 ms; comando di test eseguito ed esito; riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>` se il worker la misura, altrimenti il motivo per cui non serve.

## Verifica (manifest)
`node -e <script>` dichiarato in `.icm/test-stato-occupato/run.json`, timeout 600000 ms, su Linux con Node 22 dalla root. Fallisce se:
- `.claude/routing/autopilot.cjs` o `.claude/routing/state.cjs` differiscono byte per byte da `git show dba7286:<file>`;
- l'elenco dei titoli dei test di primo livello differisce da quello di `dba7286`, o il file contiene `.skip(`, `.only(`, `.todo(` o le opzioni corrispondenti;
- nel blocco del test bersaglio manca una delle asserzioni del requisito 2, compreso il limite `< 900` con «Stop attende poco»;
- l'handoff manca o è sotto 300 caratteri;
- `node --test tests/autopilot-v2.test.cjs` è rosso o ha test saltati, todo o annullati;
- il solo test (`--test-name-pattern` sul titolo, reporter TAP, un test eseguito) è rosso in una delle 20 ripetizioni;
- il solo test è rosso con un preload temporaneo (via `NODE_OPTIONS`) che aggiunge 250 ms reali a ogni `spawnSync`, o il preload non ha rallentato almeno 4 processi;
- in una copia temporanea di `.claude/routing` e del file di test il solo test è rosso senza mutanti, oppure resta verde, si blocca (90 s) o fallisce per errore di caricamento con uno dei mutanti: `STOP_WAIT_MS = 1000` (deve fallire con «Stop attende poco»), `COMMAND_WAIT_MS = 250`, `if (false || (code` al posto della scadenza in `acquire` (mai raggiunta), `deadline = Date.now() - 1` in `acquire` (già passata). Ogni sostituzione è controllata (testo unico prima, presente dopo) e il fallimento deve essere un'asserzione (`ERR_ASSERTION`) o il limite dell'orologio virtuale.

Le cartelle temporanee (preload e copia) sono rimosse alla fine, anche su errore.
