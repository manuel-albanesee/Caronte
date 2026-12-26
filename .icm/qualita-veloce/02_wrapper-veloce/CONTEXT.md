# Fase 02 - wrapper-veloce

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: `.icm/qualita-veloce/input/disegno-consolidato.md`, che copre D1-D5, D7, I1-I4, I6, I9-I13, A1-A5, A7, la sezione «Dryer obbligatorio» (qui DR1, DR2, DR4, la scrittura di DR7, DR9 per l'handoff e DR10) e W3 della sezione «Test Windows». Dipende da 01_ricevuta-v2 e usa la funzione d'impronta esportata da `quality-receipt.cjs`. Le regole T1 (cartelle temporanee) e T2 (spazio e inode) sono definite in questo contratto e non nel disegno.

## Obiettivo
`ub-quality.cjs --run` diventa più veloce a parità di controlli: crapper, dryer e mutator restano tutti eseguiti. Con `--receipt` scrive una ricevuta v2 che il check della fase 01 accetta, dryer compreso: il dryer analizza davvero anche i file JS (oggi li salta con «dryer: non supporta») e la ricevuta prova la lettura di ogni file soggetto.

## Riapertura A7: conteggio di `executed`
La fase era chiusa con ricevuta valida (BASE_02 della prima chiusura: 23a2263). Si riapre per A7 dopo il secondo tentativo della fase 03, fallito con la precondizione soddisfatta. In questa riapertura cambia solo il conteggio di `mutation.executed`; tutte le altre scelte e i criteri 1-15 restano come sono e restano verdi. Il secondo giro (sezione «Riapertura A7, secondo giro») aggiunge solo R6 nel bail-runner e la base R7 della procedura di qualità.

Evidenza:
- Secondo tentativo della fase 03, con lo stesso `review.json` (`ranges: [[36,36]]`) in `$R/A`, `$R/B` e `$R/C`, sul file `.claude/routing/isolation-guard.cjs`:
  - A: 280 s, 1 worker, `full`;
  - B: 150 s, 3 worker, `full`, timeouts 0;
  - C: 96 s, `incremental`, `reuse.kind: same`, timeouts 0.

  A, B e C hanno dato 24 `killed`, 2 `survived` e 0 `uncovered`. `--compare` è uscito con 1 con un solo motivo: «C .claude/routing/isolation-guard.cjs: executed 26 diverso dai sopravvissuti di B (2)».
- Causa: `mutationOf` conta le righe `KILLED|SURVIVED file:line` del log. Il mutator stampa però un esito per ogni sito coperto, compresi quelli riportati dallo storico (`_carry_forward` e `_statuses` di `engine.py`). Il conteggio dal log quindi non distingue i mutanti eseguiti da quelli riportati.
- Diagnosi con `UB_BAIL_LOG`:
  - since-last-run: 4 avvii in 77 s;
  - mutate-all: 28 avvii in 125 s.

  In entrambi i casi il log ha 26 righe di esito. Il mutator fa 2 esecuzioni fisse in più, baseline (`_remember_baseline`) e sonda (`_probe_worker`), solo se ha selezionato almeno un sito; senza siti selezionati non fa nessuna esecuzione. Ogni mutante eseguito è una sola esecuzione, senza ripetizioni, e un timeout conta come `killed`.
- Il wrapper invoca il mutator una volta per sorgente e svuota il registro prima di ogni invocazione. Il registro della corsa finale arriva a `mutationOf` come `x.run.bail`; quello della sonda (`probeForms`) è separato e non conta.
- Con il comando canonico (`--all-tests`, oppure il sorgente `bail-runner.cjs`) il bail-runner non c'è, quindi il registro resta vuoto e `timeoutsOf` restituisce `null`.
- La ricevuta v2 (`countReasons` di `quality-receipt.cjs`) richiede `executed` intero >= 0. Un valore `null` fa fallire il check. `checkBC` di `--compare` confronta `executed` con i sopravvissuti di B, quindi un `null` fa fallire anche il confronto.

Scostamento motivato da A1 del disegno. A1 prevede che `executed` si conti dalle righe `LABEL file:line desc` del log, e il disegno non si modifica perché è un input della fase 01. Questo contratto sostituisce quella regola con le seguenti, per l'evidenza qui sopra:
- con il bail-runner, `executed` si misura dal registro `UB_BAIL_LOG`;
- con il comando canonico, `executed` si ricava dal log solo nei piani `--mutate-all` (`full` o `lines`), dove ogni esito entro le righe è prodotto da questa invocazione.

A4 non cambia: `executed` di C resta uguale ai sopravvissuti di B. La fase 01 non si riapre, perché la ricevuta v2 non cambia schema.

Decisione (R1-R5, da applicare senza cambiarla). Tutto sta in `tools/ub-quality/ub-quality.cjs`. Le funzioni nuove sono pure, piccole ed esportate:
- R1. `startsOf(bailText)` conta le righe il cui primo token, dopo `trim` e separazione su spazi, è `start`. Le righe `end`, `enospc`, vuote o malformate non contano. `timeoutsOf` non cambia.
- R2. `outcomeLinesOf(text, lines)` restituisce `{ covered, survived }` e usa la regex `/^(KILLED|SURVIVED) +\S+:(\d+) /gm`, la stessa forma di oggi più il gruppo del numero di riga:
  - una riga conta solo se il suo numero di riga è in `lines`; con `lines` `null` o assente contano tutte;
  - `covered` conta le righe `KILLED` e `SURVIVED`, `survived` solo le righe `SURVIVED`.
- R3. `executedOf({ bail, text, plan, canonical })`, con `o = outcomeLinesOf(text, plan.lines)`:
  - Comando canonico: con `plan.mode === 'incremental'` restituisce `null` (difesa: per R4 non deve succedere), altrimenti restituisce `o.covered`.
  - Bail-runner:
    - `s = startsOf(bail)` ed `e = s === 0 ? 0 : s - 2`;
    - `low = plan.mode === 'incremental' ? o.survived : o.covered`;
    - restituisce `e` se valgono insieme `s !== 1`, `e >= low` ed `e <= o.covered`, altrimenti `null`.

  Motivo dei limiti:
  - in `full` e `lines` (`--mutate-all`) ogni sito coperto entro le righe viene eseguito, quindi `e` deve essere uguale a `covered`;
  - in `incremental` il mutator salta solo i siti `killed` con forma invariata, quindi ogni sito finale `survived` è stato eseguito in questa invocazione (`e >= survived`) e nessun sito oltre i coperti (`e <= covered`).

  Con `s === 1` c'è una baseline senza sonda, cioè un registro incoerente.
- R4. `canonicalPlan(plan, canonical)`: con il comando canonico un piano `incremental` diventa `{ mode: 'lines', lines: plan.lines, reuse: null }` se `plan.lines` è un array, altrimenti `FULL`. Ogni altro piano, e ogni piano con il bail-runner, resta invariato.
  - Si applica in `mutateFile` al piano `first`, prima di `invokeRetry`: `canonical` è `sel.command === k.o.testCommand`, la stessa condizione già usata per `timeouts`.
  - Motivo: con il comando canonico il registro è vuoto, quindi un incrementale non sarebbe misurabile.
  - Costo, accettato: `--all-tests` e la mutazione di `bail-runner.cjs` stesso perdono il riuso incrementale. La corsa A di `--compare` è già `--full`, quindi non cambia.
- R5. `mutationOf` scrive `executed: executedOf({ bail: x.run.bail, text: x.run.text, plan: x.plan, canonical: x.sel.command === k.o.testCommand })`. Il piano è quello finale restituito da `invokeRetry`, quindi `FULL` dopo un ripasso.
  - Se il valore è `null`, il wrapper scrive con `k.ctx.out` una riga `ub-quality: executed non misurabile per <rel>: avvii <s>, coperti <covered>, sopravvissuti <survived>, mode <mode>`. Nella riga, `<s>` è `startsOf(bail)` anche con il comando canonico.
  - L'exit del wrapper non cambia. Il `null` resta in ricevuta e fa fallire `quality-receipt.cjs check` (`countReasons`) e `--compare`: la discordanza emerge e non si corregge in silenzio.
  - Per tenere `mutationOf` sotto CRAP 10, il calcolo e la riga d'uscita stanno in una funzione a parte; `mutationOf` resta un costruttore di oggetto senza rami nuovi.

Casi attesi di `executedOf` (sono anche i test del criterio 16):

| caso | comando | mode | avvii S | righe di esito (covered / survived) | `executed` |
|---|---|---|---|---|---|
| c1 | bail | full | 28 | 26 / 2 | 26 |
| c2, fase 03 | bail | incremental | 4 | 26 / 2 | 2 (oggi 26) |
| c3 | bail | full | 0 | 0 / 0 | 0 |
| c4, registro mancante | bail | full | 0 | 26 / 2 | `null` |
| c5 | bail | full | 1 | 0 / 0 | `null` |
| c6, avvii insufficienti | bail | full | 4 | 26 / 2 | `null` |
| c7 | bail | incremental | 2 | 26 / 2 | `null` (0 < 2) |
| c8 | bail | incremental | 30 | 26 / 2 | `null` (28 > 26) |
| c9, limite basso | bail | incremental | 4 e 3 | 26 / 2 | 2 e `null` |
| c10, limite alto | bail | incremental | 28 e 29 | 26 / 2 | 26 e `null` |
| c11, filtro righe | bail | lines `[10,11]` | 4 | righe 10, 11, 30: 2 / 0 | 2 |
| c12, filtro righe | canonico | lines `[10,11]` | 0 | righe 10, 11, 30: 2 / 0 | 2 |
| c13 | canonico | full | 0 | 26 / 2 | 26 |
| c14, difesa | canonico | incremental | 0 | 26 / 2 | `null` |
| c15 | bail | full | 2 | 0 / 0 | 0 |
| c16, rumore | bail | full | 4 | 2 valide più `KILLED src/a.cjs:3` senza descrizione e una riga di rumore | 2 |

## Riapertura A7, secondo giro: registro annidato e base della review
R1-R5 sono scritti e restano come sono: 301 test mirati su 301 verdi, 8 test rossi sul codice della prima chiusura, CRAP massimo 9. Le modifiche R1-R5 non sono ancora committate; b94dbf8 è il commit dei contratti della prima riapertura. Questo giro aggiunge R6 e cambia la base della procedura di qualità (R7). Non toglie e non allenta nessun controllo: crapper, dryer e mutator restano obbligatori, e R1-R5 non si toccano.

Evidenza della corsa ufficiale fallita, eseguita con `--base b94dbf8`:
- `ub-quality.cjs --run --receipt` è durato 6 minuti ed è uscito con 0: 0 sopravvissuti, 0 timeout.
- `quality-receipt.cjs check` è poi uscito con 1 per quattro motivi:
  1. `nessuna riga cambiata in tools/ub-quality/bail-runner.cjs`;
  2. `nessuna riga cambiata in tests/ub-quality-metrics.test.cjs`;
  3. `mutation.executed non intero o negativo` per `tools/ub-quality/ub-quality.cjs`;
  4. riga `Dryer:` assente in `handoff.md`. Questo motivo era atteso, perché l'handoff si scrive dopo.
- Causa del motivo 3. Il log riporta `executed non misurabile ... avvii 60, coperti 28, sopravvissuti 0, mode lines`. 60 = 2 × (28 + 2): ogni esecuzione ha scritto 2 righe `start` invece di una. Le scrive il test `'bail-runner: da riga di comando esce 2 senza file e 0 con un test verde'` (oggi intorno alla riga 719 di `tests/ub-quality.test.cjs`). Quel test lancia il bail-runner reale senza `env`, quindi eredita `UB_BAIL_LOG`, e il bail-runner annidato scrive il proprio `start` nel registro della corsa esterna. `runAll` passa ai figli l'ambiente intero, `UB_BAIL_LOG` compreso.
- Prova riproducibile. `UB_BAIL_LOG=<log> node tools/ub-quality/bail-runner.cjs <test>` scrive:
  - 2 righe `start` con `tests/ub-quality.test.cjs`;
  - 1 riga `start` con ciascuno degli altri due test.
- Rischio collegato. `timeoutsOf` legge lo stesso registro. Un bail-runner annidato ucciso o con le righe intrecciate potrebbe produrre un falso timeout.
- Causa dei motivi 1 e 2. `rangeReasons` di `quality-receipt.cjs` respinge ogni output di codice della fase che non ha righe cambiate rispetto a `review.baseCommit`. Rispetto a b94dbf8:
  - `bail-runner.cjs` e `tests/ub-quality-metrics.test.cjs` non hanno modifiche;
  - restano però output della fase in `run.json` e soggetti della procedura.

Decisione. Valuto la proposta del coordinatore: (a) togliere `UB_BAIL_LOG` dall'ambiente dei figli; (b) usare `--base 23a2263`. La accetto in entrambe le parti, con le precisazioni che seguono.
- R6. In `tools/ub-quality/bail-runner.cjs`, `runAll` costruisce l'ambiente dei figli come copia di `env` senza la chiave `UB_BAIL_LOG`. Con E (T1c) la copia riceve anche `TMPDIR`, `TMP` e `TEMP` uguali a E; senza E, nessuna delle tre chiavi viene aggiunta. Una forma possibile:
  ```js
  const { UB_BAIL_LOG: _log, ...rest } = env;
  const childEnv = dir ? { ...rest, TMPDIR: dir, TMP: dir, TEMP: dir } : rest;
  ```
  - L'oggetto `env` del chiamante non si modifica (nessun `delete` su `env` o su `process.env`).
  - Tutto il resto resta com'è:
    - `UB_BAIL_TMP` e le altre variabili continuano a passare ai figli;
    - restano invariati `stdio: 'inherit'`, l'assenza di shell, l'ordine degli argomenti, il primo exit diverso da 0, l'exit 2 senza file e il formato delle righe `start`, `end` ed `enospc`;
    - il bail-runner continua a scrivere nel proprio `UB_BAIL_LOG`, che legge dal suo `env`.
  - Motivo. Il registro descrive solo le esecuzioni del bail-runner che il mutator ha avviato direttamente. Un bail-runner annidato, avviato da un test, non è un'esecuzione del mutator. Con R6 il registro ha un `start` e un `end` per ogni esecuzione diretta, quindi R3 dà di nuovo S = mutanti + 2 e `timeoutsOf` conta solo i timeout veri.
  - Perché qui e non nei test. Passare un `env` esplicito nel solo test della riga 719 correggerebbe il sintomo, ma lascerebbe la trappola a ogni test futuro che lancia il bail-runner. R6 corregge la causa in un solo punto.
  - Il test della riga 719 non va modificato: con R6 non sporca più il registro. Il worker lo lascia com'è.
- R7. La base della procedura di qualità è `BASE_02 = 23a2263`, sia per la review (punto 2) sia per i `--equivalent` (punto 5). 23a2263 è il commit dei contratti della prima chiusura e precede ogni implementazione della fase (e1e9b4e). Rispetto a 23a2263, con l'albero di lavoro attuale (`git diff --stat 23a2263`, verificato alla stesura):
  - `bail-runner.cjs` non esiste nella base, quindi la review lo segna `new` e il piano è `full`;
  - `ub-quality.cjs`, `tests/ub-quality.test.cjs` e `tests/ub-quality-metrics.test.cjs` hanno righe cambiate.
  - `rangeReasons` è quindi soddisfatto per i quattro soggetti, senza toccare file che non cambiano davvero.
  - La stessa base ha già prodotto la ricevuta valida della prima chiusura.
  - Alternative scartate:
    - b94dbf8, oppure un commit nuovo dei contratti: anche dopo R6, `tests/ub-quality-metrics.test.cjs` resterebbe senza righe cambiate e il motivo 2 resterebbe. Toglierlo dagli output o dai soggetti allenterebbe un controllo; modificarlo ad arte violerebbe la regola «solo file che cambiano davvero».
    - e1e9b4e: è il commit dell'implementazione. Rispetto a e1e9b4e, `tests/ub-quality-metrics.test.cjs` è invariato.
  - Costo, accettato: gli intervalli coprono tutta la fase, quindi il mutator ripassa tutte le funzioni toccate dalla fase (circa 30 minuti, contro i 59 del giro ufficiale della prima chiusura). Il riuso incrementale resta solo dove l'impronta è uguale (D3). Con la base larga si applicano a tutto il codice della fase anche:
    - CRAP < 10 su ogni funzione toccata (criterio 15);
    - nessun mutante sopravvissuto non motivato (punto 4 della procedura);
    - motivazione di ogni coppia dryer toccata.

## Scelte confermate
- D1: il default dei worker è max(1, `os.cpus().length` - 1). `--workers N` ha la precedenza su `UB_MUTATOR_WORKERS`, che ha la precedenza sul default. Un valore non valido dà exit 2 con messaggio. Al mutator arriva `--max-workers N`.
- D2: le righe da mutare sono l'unione degli intervalli [line, endLine] delle forme toccate dagli intervalli di `output/review.json` della cartella `--receipt`. Le forme si ricavano da una scansione (`--scan`) o dallo snapshot. Il mutator riceve `--mutate-all --lines <...>`, con `mode: lines`. `cli.py` accetta solo numeri singoli separati da virgola (verificato): il wrapper espande gli intervalli in `n,n+1,...` senza spazi.
- Si usa `mode: full` (con `--mutate-all`) nei casi seguenti:
  - il file è nuovo;
  - manca `review.json`;
  - gli intervalli non sono ricavabili;
  - è stato passato `--full`;
  - l'argomento `--lines` espanso supera 8000 caratteri (limite unico su ogni piattaforma, per la riga di comando di Windows).
- D3, I3, I4: con impronta uguale a quella salvata, campo `source` compreso, il mutator gira in modalità since-last-run (`mode: incremental`, `reuse.kind: same`). Se il sorgente è cambiato non c'è mai `incremental`: si usa `lines` (`--mutate-all` sulle funzioni toccate) oppure `full`. Con soli test estesi per prefisso si usa `reuse.kind: test-prefix`. In tutti gli altri casi, compresa l'impronta `null`, si usa `--mutate-all`. L'impronta viene da `quality-receipt.cjs`; il wrapper non ne ha una copia propria.
- I9, incremental dopo lines: se la corsa precedente salvata era `lines`, la corsa `incremental` ripassa le stesse righe (`--lines` identico) e la ricevuta le riporta in `mutation.lines`. Se le funzioni toccate ora non coincidono con quelle coperte dalla corsa precedente, niente riuso: `lines` o `full`.
- D4, I1: per ogni sorgente si seleziona il sottoinsieme dei test del comando canonico che lo raggiungono, con una regola prudente. Un test si esclude solo se è provato che non raggiunge il sorgente, cioè se nessun `require` statico, diretto o transitivo, porta al sorgente e il test non avvia processi figli. Nel dubbio il test resta incluso. Con `--all-tests` si usano tutti i test.
- Ogni sorgente ha una sua invocazione del mutator, con `--test-command "node tools/ub-quality/bail-runner.cjs <test...>"`. Eccezione I10: con `--all-tests` il mutator riceve direttamente il comando canonico, senza bail runner, così la corsa A di `--compare` ha `command` canonico.
- I12: la ricevuta riporta per file `mutation.tests {selected, excluded}`; `selected` è nello stesso ordine dei test nel `command` per file (O1).
- O1, ordine dei test (decisione Opus, da applicare senza cambiarla). L'ordine lo calcola il wrapper, non il bail-runner:
  - nuova funzione pura esportata `orderTests(root, rel, tests)` in `ub-quality.cjs`, usata in `testsFor` solo sul ramo che compone il comando con il bail-runner; i rami con il comando canonico (`--all-tests` e `bail-runner.cjs` stesso) restano invariati;
  - `stem(p)`: separatori normalizzati a `/`, basename in minuscolo, tolta l'ultima estensione, poi tolti il suffisso `/[._-](test|spec)$/` e il prefisso `/^test_/`;
  - rango 0 se `stem(test) === stem(rel)` e lo stem non è vuoto, altrimenti 1; i test di rango 0 vengono prima;
  - a parità di rango, dimensione in byte crescente (file illeggibile = 0);
  - a parità ancora, ordine di ingresso, con sort stabile e senza indice;
  - `mutation.tests.selected` ha lo stesso ordine del comando. L'impronta cambia una sola volta, per il campo `command`. Il formato di `UB_BAIL_LOG` non cambia.
- `bail-runner.cjs`:
  - esegue i file nell'ordine degli argomenti, senza riordinarli; `sizeOf`, `sortBySize` e il loro export si tolgono;
  - esegue `spawnSync(process.execPath, ['--test', f], {stdio: 'inherit'})` senza shell;
  - esce con il primo codice diverso da zero;
  - esce con 2 se non riceve file;
  - I11: se è impostata `UB_BAIL_LOG` (percorso assoluto, fuori dalle copie di lavoro, scelto dal wrapper per file), scrive una riga di inizio e una di fine per ogni esecuzione con id univoco (pid + contatore), ognuna con una sola `fs.appendFileSync`.
  - R6: non passa `UB_BAIL_LOG` ai figli. Il resto dell'ambiente passa invariato, salvo `TMPDIR`, `TMP` e `TEMP` di T1c.
- I11: il wrapper conta come timeout ogni inizio senza fine e scrive `mutation.timeouts`; vale `null` quando il comando è il canonico (`--all-tests`).
- I2: al mutator arriva sempre `--use-existing-coverage`, sull'lcov che il wrapper genera già.
- D7, A5: il filtro `tested-at` sparisce da `loadMutateDocs`. Le forme e gli esiti di un file valgono solo se vengono dall'invocazione per file di questa corsa: ci vogliono exit registrata, log per file in `output/logs/mutator-<n>.log` con sha256 in ricevuta e lo sha256 dello snapshot prima e dopo. Senza invocazione, il file resta con il sopravvissuto `missing` come oggi.
- I6, cache dello snapshot e dell'impronta:
  - se esiste `.caronte`, la cache è `.caronte/.metrics` come oggi;
  - altrimenti va in `<git rev-parse --git-common-dir>/caronte-ub-quality/`;
  - senza git non ci sono cache né riuso.

  La root resta pulita e il comportamento di M1-M12 non cambia. Il file `UB_BAIL_LOG` sta nella stessa cache o nella cartella del run R (T1a, fuori dalla cartella M di T1b), mai nella root. Il wrapper lo crea vuoto prima di ogni invocazione.
- D5, A1: ricevuta `version: 2` con `host`, e con `files[i].mutation` per ogni sorgente analizzato dal mutator, nella forma definita dal contratto 01. `testCommand` resta il comando canonico, mentre `command` è quello effettivo per file. `executed` segue R1-R5 della sezione «Riapertura A7», non il conteggio delle righe del log di A1.
- A4: `--compare A.json B.json C.json` ha exit 0 solo se valgono tutte le condizioni seguenti, altrimenti exit 1 con l'elenco dei motivi:
  - Insiemi di file:
    - i tre insiemi di file coincidono;
    - per ogni file lo sha256 coincide;
    - ogni file ha `sites` < 60.
  - Corsa A: `workers` = 1, `mode: full` e `command` uguale al canonico.
  - Corsa B: `workers` >= 2 e `mode: full`.
  - Confronto tra A e B: per ogni file stessi id in `outcomes` e stesso esito per id. Un mutante `killed` in A e `survived` in B va riportato per nome.
  - Corsa C:
    - `mode: incremental`;
    - `fingerprint` uguale a quello di B;
    - `outcomes` uguali a quelli di B;
    - `executed` uguale al numero dei sopravvissuti di B per file.
  - Timeout (I11): B e C hanno `timeouts` = 0 per ogni file; un valore > 0 o `null` dà exit 1. Il motivo di `checkTimeoutsAndHost` è `<corsa> <file>: timeouts ${t}, atteso 0`, con il valore interpolato così com'è (`null` stampa `null`, `undefined` stampa `undefined`).
  - Selezione (I13): in B ogni file ha almeno un test in `tests.excluded` e almeno due in `tests.selected`.
  - Ogni ricevuta ha `host`, `startedAt` e `finishedAt`.
- DR1: il dryer gira su copie in `fs.mkdtempSync` sotto la cartella del run R (T1a), quindi fuori dalla root; `.js/.cjs/.mjs` diventano `.js.ts/.cjs.ts/.mjs.ts`, `.jsx` diventa `.jsx.tsx`, i file TS restano invariati. Invocazione: `dryer --root <tmp> --threshold 0.8 --min-lines 4 --min-nodes 20 --format edn <file nominati uno per uno>`. I percorsi dell'esito tornano ai nomi originali. `DRYER_EXT` e `supportsTool` comprendono la famiglia JS; la nota «dryer: non supporta» sparisce. `dry.edn` nasce in tmp e si copia in `output/logs/dry.edn`.
- DR2: il canarino `__caronteDryCanary__` (almeno 6 righe, più di 20 nodi) si appende solo alle copie dei file soggetto; in tmp si aggiunge `__caronte_canary__.ts`. Un soggetto è letto solo se il suo canarino (start-line maggiore delle righe originali) fa coppia con il file canarino; le coppie con un canarino si scartano. `node --check` via `spawnSync(process.execPath, ...)` su ogni soggetto `.js/.cjs/.mjs`, con exit in `nodeCheck`.
- DR4: soggetti = file di `review.json` con estensione in `SUPPORTED`, test compresi. Corpus = `git ls-files --cached --others --exclude-standard` filtrato sulle estensioni analizzabili, esclusi `.icm/`, `coverage/`, `target/`, `.metrics/`, `node_modules/` e le cartelle con un `.git` annidato; deduplica con `fs.realpathSync`; le copie byte per byte non si fondono.
- DR7, scrittura: oggetto `dry {threshold, minLines, minNodes, edn{path, sha256}, corpus{count, sha256}, analyzed[], pairs[], untouched}` con le sole coppie toccate (lati con `file`, `start`, `end`, `sha256` e id da `dryPairId` di `quality-receipt.cjs`, senza copie locali), e `tools.dryer {exit, log, logSha256}`.
- DR10: un soggetto fuori dalla famiglia JS/TS entra in `analyzed` con `canary:false` e `nodeCheck:null`; il check lo respinge.
- W3: le attese di `tests/ub-quality.test.cjs:517-524` (`--receipt` assoluto) usano separatori `\` dove il wrapper restituisce `/`; si corregge l'attesa (percorso POSIX), non il wrapper e senza indebolire l'asserzione.
- T1, cartelle temporanee. Motivo: il 25 dicembre circa 200.000 cartelle `mkdtemp`, ognuna con un repository Git, sono rimaste in `/tmp` perché il mutator ha interrotto i test a metà, e gli inode sono finiti.
  - T1a, cartella del run. All'avvio di `--run` il wrapper:
    - crea `R = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-ubq-'))`;
    - scrive `R/.owner` con il proprio pid, con una sola `fs.writeFileSync`;
    - esce con 2 prima di avviare qualsiasi strumento se `fs.realpathSync(R)` sta dentro `fs.realpathSync(root)`.

    Ogni processo figlio del wrapper riceve `TMPDIR`, `TMP` e `TEMP` uguali a R, su ogni piattaforma, Windows compreso. Vale per copertura, crapper, dryer, `node --check` e mutator (per il mutator vedi T1b). Il resto dell'ambiente non cambia, `NODE_OPTIONS` del mutator compreso. Anche le copie DR1 e ogni altra `mkdtemp` del wrapper nascono sotto R.

    Il wrapper cancella R in un `finally` con `fs.rmSync(R, {recursive: true, force: true, maxRetries: 3})`. Lo fa anche dopo un'eccezione o un exit diverso da 0. Se la cancellazione fallisce (per esempio EBUSY sotto Windows), scrive su stderr un avviso con il percorso e l'exit non cambia.
  - T1b, cartella per invocazione del mutator. Prima di ogni invocazione il wrapper crea `M = fs.mkdtempSync(path.join(R, 'm-'))` e la passa al mutator in `TMPDIR`, `TMP`, `TEMP` e `UB_BAIL_TMP`. Cancella M dopo il ritorno di `spawnSync`, la misura T2 e la lettura dei log, prima dell'invocazione successiva. È sicuro perché le invocazioni sono una dopo l'altra (D4): quando M si cancella, il mutator non aspetta più nessuna esecuzione di quell'invocazione.
  - T1c, cartella per esecuzione del bail-runner. Vale solo se è impostata `UB_BAIL_TMP` e solo se il bail-runner ha ricevuto file (senza file esce con 2 come prima). Il bail-runner:
    - crea `E = fs.mkdtempSync(path.join(UB_BAIL_TMP, 'br-'))`;
    - scrive `E/.owner` con il proprio pid, con una sola `fs.writeFileSync`;
    - passa E ai suoi figli in `TMPDIR`, `TMP` e `TEMP`;
    - cancella E in un `finally`, quando i figli sono finiti.

    La pulizia non cambia mai l'exit: resta il primo codice diverso da zero. Se il bail-runner riceve un errore con codice ENOSPC (per esempio su `mkdtemp` o su `.owner`), fa tre cose:
    - prova ad aggiungere una riga `enospc <id> <messaggio>` a `UB_BAIL_LOG`, che esiste già, quindi non serve un inode nuovo;
    - scrive l'errore su stderr;
    - esce con 1.

    T2 fa poi fallire la corsa.
  - Pulizia degli avanzi. Un processo ucciso lascia la sua cartella: il mutator può uccidere il bail-runner per timeout, e `spawnSync` blocca i gestori dei segnali. Per questo, all'avvio:
    - il bail-runner esamina le cartelle sorelle `br-*` dentro `UB_BAIL_TMP`;
    - il wrapper esamina le cartelle sorelle `caronte-ubq-*` accanto a R.

    Ciascuno cancella una cartella solo se valgono tutte e tre le condizioni:
    - `.owner` esiste e contiene un pid intero positivo;
    - il pid non è il proprio;
    - `process.kill(pid, 0)` lancia ESRCH.

    Una cartella resta dov'è in questi casi:
    - non ha `.owner`, anche se un'altra esecuzione l'ha appena creata e non l'ha ancora scritto;
    - `.owner` è malformato;
    - il pid è vivo oppure `process.kill` risponde EPERM.

    Se un pid è stato riusato da un altro processo, si produce al più un avanzo, mai la cancellazione di una cartella viva. Un'esecuzione è viva se il suo bail-runner (o il suo wrapper) è vivo. Se il mutator ha ucciso un bail-runner, un processo di test rimasto orfano non è un'esecuzione viva: il mutator ne ha già scartato l'esito, quindi la sua cartella si può cancellare.
  - Senza `UB_BAIL_TMP` (bail-runner lanciato a mano) non ci sono cartella propria né pulizia: il comportamento resta quello di prima. Con `--all-tests` (I10) il bail-runner non c'è e valgono solo T1a e T1b.
- T2, spazio e inode.
  - Misure. Prima e dopo ogni invocazione del mutator, il wrapper misura con `fs.statfsSync` la cartella R e la root:
    - byte liberi = `bavail * bsize`;
    - inode liberi = `ffree`, considerati solo se `files` > 0. Sotto Windows `files` vale 0 e gli inode non contano.

    La misura dopo l'invocazione si fa prima di cancellare M, così vede anche gli avanzi dell'invocazione.
  - Soglie fisse. Nessuna variabile d'ambiente né opzione le abbassa:
    - byte liberi: almeno 1 GiB (1073741824). Sotto questa riserva, le copie di lavoro dei worker, l'lcov, i log e le copie del dryer rischiano di esaurire il disco a metà corsa.
    - inode liberi: almeno 200000. Il 25 dicembre 16.777.216 inode sono finiti con circa 200.000 cartelle, cioè circa 84 inode per fixture Git. Quindi 200000 inode bastano per circa 2400 fixture in volo tra tutti i worker, più le copie di lavoro.
  - Log. Dopo ogni invocazione il wrapper cerca tre stringhe, senza distinguere maiuscole e minuscole: `ENOSPC`, `No space left on device` e `There is not enough space on the disk`. Le cerca nel log per file `output/logs/mutator-<n>.log` e nel file `UB_BAIL_LOG`.
  - Errore. Si ha un errore se un valore è sotto soglia, se `fs.statfsSync` lancia un'eccezione, oppure se un log contiene una delle tre stringhe. In questi casi il wrapper:
    - non avvia altre invocazioni del mutator; se l'errore viene dalla misura prima, non avvia neanche quella corrente;
    - scrive un messaggio esplicito con percorso, valore misurato e soglia. Esempi: `ub-quality: inode insufficienti su <percorso>: <x> liberi (minimo 200000)` oppure `ub-quality: ENOSPC nel log <percorso>`. I messaggi passano da una funzione di uscita iniettabile, come `out`;
    - non scrive `quality.json` e cancella un `<receipt>/output/quality.json` già presente, così una ricevuta vecchia non passa il check;
    - esce con 1. R viene cancellata comunque (T1a).

    La cancellazione della ricevuta vecchia vale anche per l'exit 2 di T1a.
  - Corsa senza errori. Il wrapper scrive la riga `ub-quality: minimo libero <byte> byte, <inode oppure n/d> inode`, da riportare nell'handoff. La ricevuta v2 non riceve campi nuovi: lo schema è chiuso in 01.
  - Iniezione. `fs.statfsSync` arriva da `deps.statfs` (default `fs.statfsSync`), come gli altri `deps` di `main`. Nessuna variabile d'ambiente lo sostituisce.
  - Limite. Due misure per invocazione non vedono un esaurimento temporaneo a metà corsa che si libera prima della misura successiva, per esempio perché un test pulisce le sue fixture. Le stringhe cercate nei log coprono questo caso quando l'errore arriva in un log:
    - errori del mutator stesso;
    - uscita dei test che il mutator registra nel suo log;
    - la riga `enospc` del bail-runner (T1c).

    Restano scoperti tre casi:
    - un test che intercetta l'errore e fallisce con un altro messaggio;
    - un'uscita che il mutator non registra;
    - con `--all-tests`, l'errore di un test, perché non c'è il bail-runner.

    Le soglie e la pulizia T1 riducono questo rischio, ma non lo annullano.

## Chi scrive cosa
- Il worker (implementazione-sonnet o ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive i file esatti qui sotto. Nessuno è un file di controllo.
- Il coordinatore esegue la procedura di qualità e scrive `output/quality.json`, `output/review.json` e `output/qualita-veloce-001/handoff.md`. Poi lancia `icm.cjs check`.

## File esatti
- `tools/ub-quality/ub-quality.cjs` (modifica)
- `tools/ub-quality/bail-runner.cjs` (nuovo, è l'unico file nuovo)
- `tests/ub-quality.test.cjs` (modifica: test del wrapper, dell'ordine dei test O1, del bail runner, del dryer e correzione W3)
- `tests/ub-quality-metrics.test.cjs` (modifica: test sulla cache nel git common dir, sull'assenza di riuso senza git e sulla root pulita dopo il riuso)

Nella riapertura A7 il worker modifica solo:
- `tools/ub-quality/ub-quality.cjs`, con R1-R5 e l'export di `startsOf`, `outcomeLinesOf`, `executedOf` e `canonicalPlan`;
- `tests/ub-quality.test.cjs`, con i test del criterio 16.

Nella prima riapertura A7, `tools/ub-quality/bail-runner.cjs` e `tests/ub-quality-metrics.test.cjs` restavano invariati, perché il formato di `UB_BAIL_LOG` non cambia.

Nel secondo giro della riapertura A7 il worker modifica solo:
- `tools/ub-quality/bail-runner.cjs`, con R6 in `runAll`. Nient'altro nel file cambia.
- `tests/ub-quality.test.cjs`, con i test del criterio 16f. Gli altri test del file non cambiano, compreso quello della riga 719.

`tools/ub-quality/ub-quality.cjs` resta com'è dopo R1-R5: in questo giro non si modifica. `tests/ub-quality-metrics.test.cjs` non si modifica. Tutti e quattro i file restano output della fase e soggetti della procedura di qualità. Rispetto a BASE_02 = 23a2263 (R7) risultano tutti cambiati.

## Criteri di accettazione
1. D1: il default, la precedenza opzione > variabile > default, gli errori d'uso e il valore di `--max-workers` nell'invocazione sono coperti da test.
2. D2: un test verifica le righe passate con una funzione toccata parzialmente, espanse in numeri singoli separati da virgola. Un file nuovo produce `full`; un `--lines` espanso oltre 8000 caratteri produce `full`.
3. D3, I4: un test copre ciascun caso: impronta uguale (`incremental`, `same`), test esteso per prefisso (`test-prefix`), test modificato in mezzo (`full`), dipendenza cambiata (`full`), impronta `null` (`full`), sorgente cambiato con resto uguale (`lines`, mai `incremental`).
3b. I9: dopo una corsa `lines`, l'incrementale ripassa lo stesso `--lines` e la ricevuta lo riporta; con funzioni toccate diverse da quelle coperte prima non c'è riuso.
4. D4: la selezione per file esclude un test non collegato e senza processi figli, mantiene un test che usa `spawn` e lancia un'invocazione per file. `--all-tests` disattiva la selezione e passa il comando canonico senza bail runner (I10). `mutation.tests` riporta selezionati ed esclusi.
5. Bail runner: l'esecuzione nell'ordine degli argomenti senza riordino (o6), l'arresto al primo fallimento con il suo codice, l'exit 2 senza file e l'assenza di shell sono coperti da test; `sortBySize` e `sizeOf` non esistono più nel modulo né nel suo export. I11: con `UB_BAIL_LOG` il log ha inizio e fine per ogni esecuzione; un inizio senza fine produce `timeouts` = 1; con comando canonico `timeouts` è `null`.
5b. O1, ordine dei test, con test su `orderTests` e sul comando prodotto:
    - (o1) per `tools/ub-quality/ub-quality.cjs` l'ordine è `ub-quality.test`, `ub-quality-metrics.test`, `quality-receipt.test`, anche se il primo è il più grande;
    - (o2) corrispondono a `x.cjs` le varianti `x.spec.js`, `x_test.cjs`, `test_x.cjs`, quelle in maiuscolo e quelle con percorso separato da `\`; `x-metrics.test.cjs` non corrisponde a `x.cjs`;
    - (o3) un sorgente che è esso stesso un test mette se stesso per primo;
    - (o4) due test di rango 0 si ordinano per dimensione; a pari dimensione restano in ordine di ingresso; un file mancante in posizione 0 e un file vuoto in posizione 1 (entrambi dimensione 0) restano in quest'ordine;
    - (o5) il `command` in ricevuta e `mutation.tests.selected` hanno lo stesso ordine;
    - (o6) il bail-runner esegue i file nell'ordine degli argomenti, si ferma al primo exit diverso da 0 ed esegue tutti i file se sono verdi.
6. D7: uno snapshot con `tested-at` recente ma senza invocazione in questa corsa non entra nella ricevuta. Una forma eseguita sì.
7. I6: senza `.caronte` la cache sta nel git common dir e `git status --porcelain` resta vuoto. Senza git non c'è riuso. M1-M12 restano verdi.
8. La ricevuta v2 prodotta in un test passa `quality-receipt.cjs check`. Una v2 manomessa (somma degli esiti, righe) fallisce.
9. `--compare` ha un test verde e un test rosso per ogni condizione di A4.
10. Compatibilità Windows: niente shell nei processi nuovi e `path.join` per i percorsi; sotto win32 `loadavg` vale `[0,0,0]` e si accetta.
11. Dryer obbligatorio (DR1, DR2, DR4, DR7, DR10), con un binario dryer finto che scrive un `dry.edn` noto:
    - un `.cjs` duplicato produce una coppia con score 1.00 e righe originali; `b.js` e `b.cjs` non collidono; `git status --porcelain` resta vuoto;
    - fixture di accettazione a tre file: `A.cjs` modificato che duplica `C.cjs` non modificato produce una coppia toccata; `B.cjs` con errore di sintassi produce `canary:false` e `nodeCheck` diverso da 0 e il check fallisce; corretto `B.cjs`, con il motivo `--equivalent` della coppia e la riga `Dryer:` il check passa; cambiare una riga di `C.cjs` nel lato della coppia cambia l'id;
    - un test modificato che duplica un sorgente non modificato produce una coppia toccata; un symlink non raddoppia le coppie; un clone annidato con `.git` è escluso;
    - un `.py` modificato entra in `analyzed` con `canary:false` e il check lo respinge;
    - la ricevuta v2 prodotta passa `quality-receipt.cjs check` con `dry` completo.
12. W3: il test `--receipt` assoluto confronta percorsi POSIX con l'uscita del wrapper e passa su Linux senza asserzioni rimosse.
13. T1, cartelle temporanee, con binari finti che registrano il proprio ambiente:
    - copertura, crapper, dryer e mutator finti ricevono `TMPDIR`, `TMP` e `TEMP` uguali a R. Il mutator li riceve uguali a M, che sta dentro R, e riceve anche `UB_BAIL_TMP` = M. Le copie del dryer nascono sotto R;
    - R non esiste più dopo una corsa riuscita, dopo un exit 1 e dopo un'eccezione lanciata da un binario finto. M non esiste più quando parte l'invocazione successiva;
    - con `os.tmpdir()` dentro la root (`TMPDIR` puntato su una sottocartella della fixture), il wrapper esce con 2 senza avviare strumenti e cancella un `quality.json` vecchio già presente;
    - un errore simulato di `fs.rmSync` su R produce l'avviso con il percorso e lascia invariato l'exit;
    - bail-runner con `UB_BAIL_TMP`: i figli ricevono E. Alla fine E non esiste più, sia con test verdi sia con un fallimento, e l'exit non cambia. Senza `UB_BAIL_TMP` il bail-runner non crea cartelle;
    - pulizia all'avvio, per il bail-runner e per il wrapper. Viene cancellata la cartella sorella con `.owner` di un pid morto. Restano la cartella con il proprio pid, quella con il pid di un processo vivo (un figlio avviato dal test), quella senza `.owner` e quella con `.owner` malformato;
    - bail-runner con ENOSPC simulato su `mkdtemp` (tramite `fs` iniettato quando il modulo è richiesto dai test): `UB_BAIL_LOG` riceve la riga `enospc` e l'exit è 1;
    - rafforzamento: `rmSync` finale del bail-runner con la cartella E già cancellata dal figlio: exit 0, nessuna eccezione, E assente;
    - rafforzamento: `runDryer` con la cartella temporanea già rimossa produce lo stesso status del caso normale (asserito per valore, non un qualsiasi status numerico come oggi) e nessuna riga d'uscita contiene `ENOENT`.
14. T2, spazio e inode, con `deps.statfs` finto e senza riempire il disco:
    - con valori sopra soglia le invocazioni partono, la ricevuta viene scritta e compare la riga `minimo libero`;
    - byte sotto 1 GiB prima della prima invocazione. Il mutator finto non parte (non lascia traccia), l'exit è 1 e il messaggio riporta percorso e soglia. `quality.json` non viene scritto e un `quality.json` vecchio già presente viene cancellato;
    - inode sotto 200000 solo nella misura dopo la prima di due invocazioni: la seconda non parte, l'exit è 1 e la ricevuta non c'è;
    - con `files` = 0, `ffree` = 0 e byte sufficienti la corsa passa: gli inode non contano, come sotto Windows;
    - `deps.statfs` che lancia un'eccezione: exit 1, nessuna ricevuta;
    - mutator finto che scrive ENOSPC nel suo log, oppure `No space left on device` in `UB_BAIL_LOG`: exit 1, nessuna ricevuta e messaggio con il percorso del log.
15. CRAP: ogni funzione di `tools/ub-quality/ub-quality.cjs` e di `tools/ub-quality/bail-runner.cjs` toccata in questa fase (nuova o modificata, compresa `orderTests`) ha CRAP < 10 nell'esito del crapper della ricevuta. Il valore si ottiene scomponendo in funzioni più piccole e aggiungendo test, senza cambiare comportamento: i criteri 1-14 restano verdi e non si alzano soglie né si escludono funzioni. Al giro ufficiale precedente (59 minuti, 365 mutanti uccisi su 370) superavano il limite `checkModes` 27.8, `planMode` 13, `checkTimeoutsAndHost` 12.7, `checkAB` 11.4, `cmdRun` 11, `mutateFile` 11 e `checkBC` 10.4.

Criteri della riapertura A7. Ogni test nuovo si scrive prima e si vede rosso sul codice della prima chiusura; l'handoff riporta il nome del test e il motivo del fallimento iniziale.

16. R1-R3, test unitari sulle funzioni esportate:
    - `startsOf`: sul testo `start 1-1\nend 1-1\nstart 1-2\nenospc 1-2 x\n\nstart\n  start 9-9  \n` restituisce 4 (`start 1-1`, `start 1-2`, `start` senza id, `start 9-9` con spazi); restituisce 0 su stringa vuota, su `undefined` e su un testo di sole righe `end`.
    - `outcomeLinesOf`: separa `covered` e `survived`; con `lines` `[10,11]` scarta la riga 30; con `lines` `null` le conta tutte; non conta `KILLED src/a.cjs:3` senza descrizione né le righe di rumore.
    - `executedOf`: un test per ogni caso c1-c16 della tabella, con l'atteso esatto, `null` compreso. I casi c9 e c10 asseriscono entrambi i lati del limite.
16b. R4, `canonicalPlan` e integrazione:
    - test unitari: canonico più `incremental` con righe dà `lines` con le stesse righe e `reuse: null`; canonico più `incremental` senza righe dà `full`; canonico più `lines` o `full` resta invariato; bail-runner più `incremental` resta invariato.
    - test d'integrazione, con lo schema del test della sonda (seconda `receiptRun` nella stessa gitRoot con `REVIEW_LINES`): la seconda corsa con `--all-tests` passa al mutator `--mutate-all` e non `--since-last-run`, con `mode` `lines` oppure `full` e senza `reuse` in ricevuta. Lo stesso schema senza `--all-tests` resta `incremental` con `--since-last-run`, così il test prova che la deviazione vale solo per il canonico.
16c. R5, integrazione con `receiptRun` e mutator finto che scrive `opts.env.UB_BAIL_LOG`:
    - corsa incrementale (schema della sonda), mutator finto che stampa 26 righe di esito, 2 `SURVIVED` e 24 `KILLED`, su righe dentro il piano, e scrive 4 righe `start` con le loro `end`: `executed` = 2 e nessuna riga `executed non misurabile`;
    - comando bail, stdout con righe `KILLED` valide e registro vuoto: `executed` = `null`, compare la riga `ub-quality: executed non misurabile per src/a.cjs` con avvii 0, l'exit del wrapper resta quello del caso senza anomalia e `quality-receipt.cjs check` sulla ricevuta prodotta fallisce con il motivo di `countReasons` su `executed`;
    - `--compare` su una terna in cui C ha `executed: null`: exit 1 con il motivo `C <file>: executed null diverso dai sopravvissuti di B (<n>)`. Il messaggio di `checkBC` non cambia; il test ne usa il testo attuale.
16d. Test esistenti basati sul log, da aggiornare in questo modo e solo così:
    - `'--receipt: l oggetto mutation riporta forme, conteggi, esiti ed executed dal log (D7)'` (oggi intorno alla riga 1211). Il mutator finto stampa 2 righe valide ma non scrive il registro, e il comando è il bail-runner: con R3 darebbe `null`. Il test diventa «... ed executed dal registro (D7)» e il mutator finto scrive in `opts.env.UB_BAIL_LOG` 4 righe `start` con le loro `end` (2 fisse più 2 mutanti). L'atteso resta `executed` = 2 e tutte le altre asserzioni restano. Se il piano della fixture non comprende le righe 10 e 20, si sistema la fixture (piano `full`), non l'atteso.
    - `'invokeMutator: il log bail del giro arriva ai timeouts della ricevuta'` (oggi intorno alla riga 1998) scrive `start 1-1` e basta, quindi con R3 `executed` diventa `null`. L'asserzione `timeouts` = 1 e `status` 0 resta. Il test aggiunge `assert.equal(m.executed, null)`, perché un registro con un solo avvio è incoerente (c5).
    - Prima di consegnare, il worker cerca in `tests/ub-quality.test.cjs` ogni mutator finto che stampa righe `KILLED` o `SURVIVED`, oppure che scrive `UB_BAIL_LOG`. Riporta nell'handoff l'elenco con l'esito di ciascuno. Un test che asserisce un check verde con righe di esito e senza registro va corretto scrivendo il registro, non togliendo l'asserzione. Alla lettura del contratto risultano soltanto i due test sopra; i test di `cmpFile` e di `compareReceipts` costruiscono ricevute a mano e non cambiano.
16e. Qualità della riapertura:
    - `startsOf`, `outcomeLinesOf`, `executedOf`, `canonicalPlan`, la funzione della riga d'uscita di R5, `mutationOf` e `mutateFile` hanno CRAP < 10 nella ricevuta. `mutateFile` era a 11: la riga di R4 non deve alzarlo, e se serve si estrae il calcolo di `first`.
    - Nel codice toccato da R1-R5 non sopravvive nessun mutante. Questo vale in particolare per gli operatori di confronto di R3 (`!==`, `>=`, `<=`, `=== 0`, la costante 2) e per il test `incremental` di R3 e R4: li uccidono i casi c5, c9, c10, c14 e c15.
    - I criteri 1-15 restano verdi.
16f. R6, secondo giro. I tre test seguenti si scrivono prima di modificare `bail-runner.cjs` e si vedono rossi sul codice attuale; l'handoff riporta per ciascuno il nome e il messaggio del fallimento iniziale.
    - (r1) Con `UB_BAIL_TMP`. Il test chiama `run([f], env, deps)` del modulo con `env = { UB_BAIL_LOG: <log temporaneo>, UB_BAIL_TMP: <cartella temporanea>, PATH: 'p' }` e uno `spawn` finto che registra `o.env`. Asserisce:
      - `Object.prototype.hasOwnProperty.call(o.env, 'UB_BAIL_LOG')` è `false`;
      - `o.env.TMPDIR`, `o.env.TMP` e `o.env.TEMP` sono uguali a E;
      - `o.env.UB_BAIL_TMP` e `o.env.PATH` sono passati invariati;
      - il registro del chiamante contiene esattamente una riga `start` e una `end` con lo stesso id.

      Oggi fallisce perché `o.env.UB_BAIL_LOG` vale il percorso del registro.
    - (r2) Senza `UB_BAIL_TMP`. Il test chiama `run([f], env, deps)` con `env = { UB_BAIL_LOG: <log temporaneo>, PATH: 'p' }`. Asserisce:
      - `o.env` non ha la chiave `UB_BAIL_LOG`;
      - `o.env.TMPDIR`, `o.env.TMP` e `o.env.TEMP` sono `undefined`;
      - `o.env.PATH` vale `'p'`;
      - `env` dopo la chiamata è `deepStrictEqual` a una sua copia presa prima, quindi non è stato modificato;
      - il registro contiene una riga `start` e una `end`.

      Oggi fallisce perché senza E `childEnv` è lo stesso `env`, `UB_BAIL_LOG` compreso.
    - (r3) Bail-runner reale annidato. Il test crea in `fs.mkdtempSync` due fixture:
      - `ok.test.cjs`, un test verde;
      - `nest.test.cjs`, un test che con `spawnSync(process.execPath, [BR, OK], { encoding: 'utf8' })` lancia il bail-runner reale su `ok.test.cjs`, con l'ambiente ereditato, e asserisce `status` 0. Il percorso assoluto `BR` di `path.join(root, 'tools', 'ub-quality', 'bail-runner.cjs')` e quello di `ok.test.cjs` sono scritti nella fixture con `JSON.stringify`.

      Il test lancia poi il bail-runner reale su `nest.test.cjs`, con `spawnSync` ed `encoding: 'utf8'`. L'ambiente è `process.env` senza `UB_BAIL_LOG` né `UB_BAIL_TMP`, più `UB_BAIL_LOG` = un registro nella cartella temporanea. Asserisce:
      - exit 0;
      - il registro contiene esattamente 1 riga `start` e 1 riga `end`, con lo stesso id.

      Oggi il registro contiene 2 righe `start` e 2 `end`, e il test fallisce su 2 diverso da 1. L'uscita dei processi figli si cattura e non si stampa (regola T2). Le fixture si cancellano in `finally`.
    - Ricerca. Prima di consegnare, il worker cerca in `tests/` ogni test che lancia il bail-runner reale (`bail-runner.cjs` in `spawnSync`, `spawn` o `execFileSync`). Riporta nell'handoff l'elenco e, per ciascuno, l'ambiente che riceve. Alla stesura risultano il test della riga 719, che resta invariato, e il nuovo (r3).
    - Qualità di R6:
      - `runAll` e ogni funzione toccata di `bail-runner.cjs` hanno CRAP < 10;
      - nessun mutante di R6 sopravvive: (r1) uccide la copia che rimette `env` intero con E, (r2) quella senza E;
      - i criteri 1-16e restano verdi, compresi i test esistenti del bail-runner (ordine, E già cancellata, status `null`, `UB_BAIL_LOG` con id unico, assenza di `TMPDIR` senza `UB_BAIL_TMP`, ENOSPC).

## Casi negativi obbligatori
- `--workers 0`, `--workers abc` e `UB_MUTATOR_WORKERS=-1`;
- impronta diversa con richiesta di riuso;
- test modificato non per prefisso;
- snapshot vecchio con `tested-at` riscritto;
- `--compare` con un mutante `killed` in A e `survived` in B;
- `--compare` con C che riesegue più siti dei sopravvissuti di B;
- `--compare` con un file da 60 siti;
- `--compare` con `timeouts` > 0 in B o in C;
- `--compare` con un file di B senza test esclusi o con un solo test selezionato;
- incremental richiesto con sorgente cambiato;
- incremental dopo lines con funzioni toccate diverse;
- `--lines` espanso oltre 8000 caratteri;
- dryer finto con fixture «errore di sintassi, nessuna coppia»: soggetto con `canary:false`, check respinto (un esito vuoto non basta);
- dryer finto con exit 1: `tools.dryer.exit` diverso da 0, check respinto;
- coppia toccata senza `--equivalent`: check respinto;
- soggetto `.py`: respinto con «dryer: lettura non provabile per .py».
- `os.tmpdir()` dentro la root: exit 2, nessuno strumento avviato;
- binario finto che lancia un'eccezione: R cancellata comunque;
- mutator finto che esce con codice diverso da 0 alla prima di due invocazioni: M cancellata prima della seconda;
- cartella sorella con `.owner` di un pid vivo, senza `.owner` o con `.owner` malformato: non cancellata, né dal bail-runner né dal wrapper;
- ENOSPC simulato su `mkdtemp` nel bail-runner: riga `enospc` ed exit 1;
- byte o inode sotto soglia, prima o dopo un'invocazione: exit 1, nessuna ricevuta, ricevuta vecchia cancellata;
- `deps.statfs` che lancia un'eccezione: exit 1, nessuna ricevuta;
- ENOSPC nel log del mutator o in `UB_BAIL_LOG`: exit 1, nessuna ricevuta;
- `x-metrics.test.cjs` per il sorgente `x.cjs`: rango 1, non 0;
- file di test mancante o illeggibile in `orderTests`: dimensione 0, nessuna eccezione;
- bail-runner con un fallimento al secondo argomento: il terzo non parte anche se è il più piccolo;
- cartella E già cancellata dal figlio prima del `finally` del bail-runner: exit 0, nessuna eccezione;
- cartella temporanea del dryer già rimossa: stesso status del caso normale, nessun `ENOENT` in uscita;
- `checkTimeoutsAndHost` con `timeouts` `undefined`: il motivo riporta `undefined`, non `null`.
- Riapertura A7:
  - registro vuoto con il bail-runner e righe di esito nel log: `executed` `null`, riga `executed non misurabile`, check della ricevuta respinto;
  - registro con un solo avvio: `executed` `null`;
  - avvii insufficienti (`full` con S - 2 < coperti): `null`, mai i coperti;
  - avvii eccessivi (S - 2 > coperti): `null`;
  - incrementale con S - 2 < sopravvissuti: `null`;
  - comando canonico con piano incrementale: R4 lo trasforma prima dell'invocazione e `executedOf` restituisce comunque `null` se lo riceve;
  - nessun ramo corregge, arrotonda o limita `executed` a un valore plausibile.
- Riapertura A7, secondo giro:
  - bail-runner annidato lanciato da un test con l'ambiente ereditato: nessuna riga nel registro della corsa esterna;
  - bail-runner senza `UB_BAIL_TMP`: i figli non ricevono `UB_BAIL_LOG` e l'`env` del chiamante non cambia;
  - nessun test elimina le righe in più del registro passando un `env` ad hoc al posto di R6, e nessun test viene tolto o reso più debole.

## Regole dei test
Le fixture vanno in `fs.mkdtempSync` e si copiano con `cpSync` e `dereference: true`. Per il mutator si usa un finto binario nella fixture, come nei test attuali; il mutator reale non va eseguito nei test. Anche il dryer è un binario finto nella fixture che scrive un `dry.edn` noto (compresa la fixture «errore di sintassi, nessuna coppia»); il dryer reale non va eseguito nei test. I test devono passare con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root contenente symlink. Niente letture di file reali tramite il runner PTC e nessuna dipendenza nuova.

Regole per T1 e T2:
- Spazio e inode si simulano solo con `deps.statfs` finto. Nessun test riempie il disco o crea molti file per avvicinarsi all'esaurimento.
- Un pid morto si ottiene da un processo figlio già terminato. Un pid vivo viene da un figlio avviato dal test e terminato in un `finally`.
- Ogni test pulisce le proprie fixture in un `finally` o in `t.after`. Un test che crea R o E controlla poi che non esistano più.
- Le tre stringhe di T2 non compaiono nei nomi dei test, nei percorsi né nei messaggi delle asserzioni. Le fixture le compongono a runtime (per esempio `'ENO' + 'SPC'`). I messaggi del wrapper si catturano con la funzione di uscita iniettata. L'uscita dei processi figli dei test si cattura e non si eredita né si stampa. Motivo: il mutator reale esegue questi test e il suo log passa dal controllo T2. Una stringa stampata dai test farebbe fallire la corsa di qualità della fase.

Regole per la riapertura A7:
- I mutator finti scrivono il registro solo in `opts.env.UB_BAIL_LOG`, che il wrapper passa per ogni invocazione. Usano l'hook `onMutator` di `receiptRun` o di `mqGit`, mai un percorso fisso.
- Le righe `start` e `end` del registro si scrivono in coppia. Mancano le `end` solo nei test che vogliono un timeout.
- Nessun test esegue il mutator reale. La regola «2 avvii fissi» viene dalla diagnosi, e i test la fissano sui finti.
- Unica eccezione, nel secondo giro: il test (r3) del criterio 16f esegue il bail-runner reale, annidato, e conta le righe `start` del proprio registro temporaneo. Non misura il mutator. Usa un registro proprio e non quello ereditato, cattura l'uscita dei figli e non tocca `UB_BAIL_LOG` né `UB_BAIL_TMP` della corsa esterna.

Il worker esegue solo `node --test tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`. Il `--test-command` della procedura di qualità comprende anche `tests/quality-receipt.test.cjs`, perché il verify di fase lo richiede, ma quel file resta fuori dal perimetro del worker. Il worker non lo esegue e non lo modifica.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/02_wrapper-veloce --base <BASE_02>`, dove BASE_02 è il commit registrato all'inizio della fase, dopo il commit della fase 01. Per la riapertura A7, secondo giro, BASE_02 è `23a2263` (R7), la base della prima chiusura. Non si usano b94dbf8 né il commit che registra questi contratti: la corsa con `--base b94dbf8` è fallita con «nessuna riga cambiata» su `bail-runner.cjs` e `tests/ub-quality-metrics.test.cjs`. Prima della review, l'orchestratore controlla con `git diff --stat 23a2263 -- <i quattro file>` che tutti e quattro risultino cambiati; se uno non lo è, si ferma e torna ad architetto-icm. Scrive la base e il motivo nell'handoff. Gli intervalli della review coprono tutta la fase. I mutanti uccisi nei giri precedenti restano nello storico e sono riusabili solo dove l'impronta non cambia (D3).
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/qualita-veloce/02_wrapper-veloce --test-command "node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" tools/ub-quality/ub-quality.cjs tools/ub-quality/bail-runner.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs
   ```
   Il comando usa il wrapper nuovo, quindi la ricevuta è v2 con dryer. `bail-runner.cjs` non esiste in BASE_02 = 23a2263, quindi la review lo segna `new`: deve risultare in `full` ed è soggetto per intero del dryer. Con R4, la mutazione di `bail-runner.cjs` usa il comando canonico, e i test (r1)-(r3) del criterio 16f devono uccidere i mutanti di R6. Il `--test-command` nomina i tre test del verify di fase, nello stesso ordine. `quality-receipt.cjs check` respinge una ricevuta il cui `testCommand` non contiene ogni test passato con `--tests` («test non presente nel testCommand»). `tests/quality-receipt.test.cjs` entra solo nel comando dei test: non è un file del piano e non viene mutato. Il wrapper applica T1 e T2. Si può tenere anche la procedura provvisoria dell'orchestratore con `TMPDIR` dedicata, perché R nasce dentro quella cartella.
4. Con un mutante sopravvissuto nel codice toccato o un CRAP >= 10 in una funzione toccata (criteri 15 e 16e) il lavoro torna al worker. I mutanti equivalenti vanno motivati nell'handoff. Se la ricevuta della riapertura ha un `executed` `null` o la riga `executed non misurabile`, l'orchestratore non ripete la corsa: riporta la riga e il registro del file e la fase torna al worker o a decisione-opus come evidenza nuova. La discordanza non si corregge a mano. Con R6 in vigore, per ogni file con il bail-runner l'orchestratore verifica nel registro che gli avvii siano `executed + 2`, oppure 0 senza siti selezionati. Un registro con il doppio degli avvii attesi vuol dire che R6 non è effettivo, e il lavoro torna al worker.
5. Per ogni coppia di `dry.pairs`: `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/02_wrapper-veloce --base <BASE_02> --equivalent <id>:<motivo>` (stessa base del punto 2, quindi `23a2263` nel secondo giro della riapertura A7; un `--equivalent` per id). Con la base larga le coppie toccate possono essere più di quelle del giro con b94dbf8: vanno motivate tutte. Una duplicazione non motivabile torna al worker.
6. Handoff con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>` e gli id citati, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 02_wrapper-veloce`.

## Esclusioni
Restano fuori `quality-receipt.cjs` (chiuso in 01), i sorgenti di mutator, crapper e dryer in `UB_TOOLS_DIR`, percorso-leggero, `.metrics`, `coverage` e `target`.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto
- Motivi
- Comandi ed esiti (orchestratore), con i tempi della ricevuta e la riga `minimo libero` di T2
- Dryer: la riga di DR9 e gli id delle coppie con il motivo
- Mutanti
- Limiti e voci da verificare
- Riapertura A7:
  - BASE_02 = 23a2263 con il motivo (R7) e l'esito di `git diff --stat 23a2263` sui quattro file;
  - evidenza del secondo tentativo della fase 03, con i numeri della sezione «Riapertura A7» e la causa;
  - scostamento da A1;
  - test rossi prima, con il nome e il motivo del fallimento;
  - esito della ricerca del criterio 16d;
  - `executed` per file della ricevuta nuova, confrontato con avvii e righe di esito.
- Riapertura A7, secondo giro:
  - evidenza della corsa con `--base b94dbf8` (6 minuti, exit 0, 0 sopravvissuti, 0 timeout) e i quattro motivi del check, con la causa di ciascuno (avvii 60 = 2 × (28 + 2));
  - R6: la riga cambiata in `runAll`;
  - test rossi (r1), (r2) e (r3), con il nome e il messaggio iniziale, e l'esito verde dopo R6;
  - esito della ricerca dei test che lanciano il bail-runner reale (criterio 16f);
  - per ogni file con il bail-runner, avvii del registro ed `executed` (avvii = `executed + 2`), più `timeouts`;
  - tempo della corsa con la base larga, mutanti sopravvissuti con la motivazione degli equivalenti e coppie dryer motivate.

## Da verificare (segnalare, non decidere)
- Se il mutator, con `--use-existing-coverage`, non rigenera la copertura. Si verifica nel log mutator della ricevuta (atteso: nessun comando di copertura avviato).
- Se `cli.py` accetta `--lines` insieme alla modalità since-last-run (I9). Se non lo accetta, I9 ricade su `lines`, mai su un incrementale senza righe.
- Se `fs.appendFileSync` di una riga corta resta atomica sotto Windows con più processi; l'id univoco permette di scartare righe malformate contandole come timeout.
- Il conteggio di `executed` dalle righe `LABEL file:line desc` del log: risolto nella riapertura A7. Il log riporta anche gli esiti dallo storico, quindi vale R1-R5. Resta da verificare che le versioni future del mutator mantengano le 2 esecuzioni fisse (baseline e sonda) per invocazione con almeno un sito selezionato. Se cambiano, R3 dà `null` e il confronto fallisce: è il comportamento voluto, e non si adatta la costante senza nuova diagnosi.
- Se più worker del mutator che scrivono nello stesso `UB_BAIL_LOG` producono righe malformate. Una riga `start` spezzata riduce S e porta a `null`, non a un valore sbagliato accettato.
- I `.jsx` del corpus non hanno `node --check` (rischio residuo DR); il costo del dryer sul repository intero è di circa 11 s.
- Se il mutator passa al comando dei test `TMPDIR`, `TMP`, `TEMP` e `UB_BAIL_TMP` (I11 dà già per scontato il passaggio di `UB_BAIL_LOG`), e dove crea le sue copie di lavoro. Se non li passa, T1c non si attiva e restano T1a e T1b.
- Se il log per file del mutator contiene l'uscita dei test. Se non la contiene, la ricerca di ENOSPC copre soprattutto gli errori del mutator e del bail-runner (limite T2). Un possibile rafforzamento è un bail-runner che legge l'uscita dei figli: va segnalato, non deciso.
- Falsi positivi T2: una corsa reale che trova legittimamente una delle tre stringhe nel log fallisce. È una scelta prudente; l'orchestratore riporta il caso.
- Se `fs.rmSync` con `maxRetries: 3` basta sotto Windows con antivirus attivo. Un avanzo produce solo l'avviso di T1a.
- R6 e altri processi annidati. Un bail-runner annidato riceve ancora `UB_BAIL_TMP` e crea la propria E nella cartella del bail-runner esterno. La pulizia all'avvio non la cancella, perché l'`.owner` esterno ha un pid vivo. Non si cambia in questo giro: va segnalato se compaiono avanzi.
- Base larga (R7). Con base 23a2263 la corsa ripassa tutta la fase. Possono tornare sopravvissuti o coppie dryer che il giro con b94dbf8 non vedeva. Si trattano con il punto 4 e il punto 5 della procedura, senza cambiare base per evitarli.

## Criterio di arresto
La fase è chiusa quando valgono tutte queste condizioni:
- il check di fase passa con ricevuta v2;
- i criteri 1-15 (con 3b e 5b) e 16-16f sono coperti;
- `review.json` ha `baseCommit` uguale a `23a2263` risolto, e il check non riporta «nessuna riga cambiata»;
- ogni `executed` della ricevuta è un intero, e il registro di ogni file con il bail-runner ha `executed + 2` avvii (oppure 0);
- l'handoff porta la riga `Dryer:` e le sezioni della riapertura A7 e del secondo giro.

Ci si ferma lì. Le corse D8 e la nuova serie A, B, C appartengono alla fase 03, che si ripete solo dopo questa chiusura.
