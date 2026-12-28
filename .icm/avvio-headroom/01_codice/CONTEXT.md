# 01_codice - caronte start passa --no-rtk a Headroom quando l'aiuto lo offre

Run: `.icm/avvio-headroom/run.json`, base Git `21f7641`. Precondizione: nessuna (prima fase).
I comandi si eseguono dalla root del progetto.

## Obiettivo
Implementare D1-D8 di [decisione.md](../input/decisione.md) sui fatti di [fatti.md](../input/fatti.md).
Oggi `caronte start` lancia `headroom wrap claude <args>`; Headroom fino alla 0.33.0, senza
`--no-context-tool`/`--no-rtk`, esegue `rtk init --global --auto-patch` e RTK 1.4.0 scrive in
`~/.claude/settings.json` l'hook autonomo `rtk hook claude`, che blocca `caronte install-project`
(sequenza GateGuard → RTK). Dopo la modifica `caronte start` prova `wrap claude --help` e aggiunge
`--no-rtk` solo se l'aiuto lo contiene, senza mai bloccare l'avvio.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md).
- Di riferimento (test che devono restare verdi): `tests/auto-update.test.cjs` (non va toccato),
  `tests/dependencies.test.cjs`, `tests/formal-doctor.test.cjs`,
  `tests/install-distribution.test.cjs`, `tests/rtk-autonomo.test.cjs`; in `tests/routing.test.cjs`
  il test «caronte start launches Headroom directly and forwards Claude options» (schema del finto
  Headroom anche su Windows).

## Scelte confermate (sintesi, il testo vincolante è decisione.md)
- D1: `--no-rtk` si aggiunge solo se stdout più stderr di `[...entry] wrap claude --help`
  soddisfa `/(^|\s)--no-rtk\b/m`. Nessun confronto di versione.
- D2: nessuna prova e nessuna opzione se prima di `--` ci sono `--no-context-tool`, `--no-rtk`,
  `--context-tool` o `--context-tool=<x>`, o se `HEADROOM_CONTEXT_TOOL` non è vuoto e non è `rtk`
  (maiuscole ignorate). Quanto segue `--` non conta.
- D3: argomenti `[...entry, 'wrap', 'claude', '--no-rtk', ...args]`.
- D4: prova con `execute(root, executable, args, 10000)`; con `status` diverso da 0 o `error`
  niente opzione e una sola riga
  `Caronte | Aiuto di Headroom non disponibile (<commandError>): avvio senza --no-rtk.`; aiuto
  riuscito senza l'opzione: nessun messaggio.
- D5: la prova viene dopo `startSync`.
- D6: in `caronte.cjs`
  `async function start(args) { return require('./headroom-setup.cjs').startHeadroom(process.cwd(), args); }`
  su una sola riga; `describe` si toglie da `caronte.cjs`.
- D7: le funzioni stanno in `headroom-setup.cjs`; i `require` di auto-update, ecc-setup,
  dependencies, terminal-ui, caronte-home e update-cli restano dentro le funzioni.
- D8: in `tests/routing.test.cjs` cambia solo il confronto delle chiamate: due righe nell'ordine,
  `["wrap","claude","--help"]` (con `pythonEntry` davanti se serve) e poi gli argomenti di oggi.
- Funzioni esportate da `headroom-setup.cjs` con le firme di decisione.md: `startHeadroom`,
  `startDependencies`, `splitPythonOption`, `launchEnvironment`, `needsContextGuard`,
  `supportsNoRtk`, `headroomLaunchArgs`, `reportSync`, `exitCodeFor`. `startHeadroom` mantiene
  ordine e messaggi di oggi e si divide finché ogni funzione ha CRAP sotto 10.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD. Prima scrive
  `tests/headroom-start.test.cjs` con T1-T10, poi il codice.
- Orchestratore:
  - prepara baseline e piano (`delivery.cjs plan`) e rivede il diff;
  - lancia crapper e mutator in modalità light su `headroom-setup.cjs` e `caronte.cjs`, con
    `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
    `--test-command "node --test tests/headroom-start.test.cjs"`;
  - esegue la prova vera di c4 (Headroom 0.28.0, RTK 1.4.0, HOME temporanea) e la riporta
    nell'handoff;
  - esegue il check.
- Test mirati:
  `node --test tests/headroom-start.test.cjs tests/routing.test.cjs tests/auto-update.test.cjs tests/dependencies.test.cjs tests/formal-doctor.test.cjs tests/install-distribution.test.cjs tests/rtk-autonomo.test.cjs`.
  Niente suite completa in locale.

## File esatti
- `caronte.cjs`: `start` di una riga (D6), `describe` tolta.
- `headroom-setup.cjs`: le nove funzioni sopra, esportate insieme agli export di oggi.
- `tests/routing.test.cjs`: solo il confronto di D8.
- `tests/headroom-start.test.cjs` (nuovo): T1-T10; non chiama `install`; `run` finto che registra.
- Output di fase:
  - `output/quality.json` e `output/review.json`;
  - `output/avvio-headroom-001/handoff.md`, con il log di azioni e motivi, l'esito di c4 e la riga
    `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- Vietato toccare: `tests/auto-update.test.cjs` e ogni altro test esistente.

## Criteri di accettazione
c1-c4 di decisione.md. Il verify (in `run.json`, robusto a CRLF) fallisce se:
- `tests/auto-update.test.cjs` differisce da `21f7641`;
- nel diff di `tests/routing.test.cjs` da `21f7641` una riga aggiunta contiene `skip`, `todo` o
  `.only`, oppure il numero di `test(` differisce dalla base;
- in `caronte.cjs` non c'è esattamente una riga che inizia con `async function start(`, contiene
  `startHeadroom(` e termina con `}`, oppure resta `const describe =`;
- `headroom-setup.cjs` non esporta come funzioni le nove funzioni elencate;
- `exitCodeFor` dà valori diversi da (23,null) 23, (null,'SIGINT') 130, (null,null) 1;
- `supportsNoRtk` non riconosce l'aiuto della 0.28 in stdout o stderr, o lo riconosce in un aiuto
  senza l'opzione o con `--no-rtkx`;
- `tests/headroom-start.test.cjs` manca, non cita `startHeadroom`, `headroomLaunchArgs`,
  `--no-rtk`, `--help`, `ETIMEDOUT`, `EACCES`, `lean-ctx` e `10000`, o contiene test saltati
  (`.skip`, `.todo`, `skip:`, `todo:`) dopo aver tolto una sola volta l'occorrenza esatta
  `t.skip('Windows blocca gli eseguibili non firmati su questa macchina.')`: è il salto di T8,
  raggiungibile solo se Windows rifiuta l'eseguibile finto, con lo stesso criterio di
  `tests/routing.test.cjs`;
- l'handoff manca della riga `Dryer:` nel formato indicato;
- i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/avvio-headroom/01_codice --tests tests/headroom-start.test.cjs`
  fallisce.

## Casi limite
- Headroom 0.34.0 e successive (0.46.0): l'aiuto non contiene l'opzione e `--no-context-tool`
  fermerebbe l'avvio; non va mai passata senza prova.
- `['-r','--','--no-rtk']`: il `--no-rtk` dopo `--` è di Claude Code e non conta come scelta (T4).
- Finto Headroom di routing che esce con 23 anche per l'aiuto: l'opzione non si aggiunge e il
  messaggio di D4 viene scritto una volta.
- Errore di `startSync`: registrato, l'avvio continua.

## Criterio di arresto
Fermati quando:
- i test mirati passano;
- le funzioni toccate o nuove hanno CRAP sotto 10;
- i mutanti sono uccisi o motivati come equivalenti nell'handoff;
- l'handoff è scritto.

Restituisci BLOCCATO se per finire servirebbe:
- modificare `tests/auto-update.test.cjs` o, in `tests/routing.test.cjs`, più del confronto di D8;
- un modulo nuovo al posto di `headroom-setup.cjs`;
- bloccare l'avvio quando la prova dell'aiuto fallisce.
