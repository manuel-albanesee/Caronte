# Fase 02 - wrapper-veloce

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: `.icm/qualita-veloce/input/disegno-consolidato.md`, che copre D1-D5, D7, I1-I4, I6, I9-I13, A1-A5, A7, la sezione «Dryer obbligatorio» (qui DR1, DR2, DR4, la scrittura di DR7, DR9 per l'handoff e DR10) e W3 della sezione «Test Windows». Dipende da 01_ricevuta-v2 e usa la funzione d'impronta esportata da `quality-receipt.cjs`.

## Obiettivo
`ub-quality.cjs --run` diventa più veloce a parità di controlli: crapper, dryer e mutator restano tutti eseguiti. Con `--receipt` scrive una ricevuta v2 che il check della fase 01 accetta, dryer compreso: il dryer analizza davvero anche i file JS (oggi li salta con «dryer: non supporta») e la ricevuta prova la lettura di ogni file soggetto.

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
- I12: la ricevuta riporta per file `mutation.tests {selected, excluded}`.
- `bail-runner.cjs`:
  - ordina i test per dimensione crescente;
  - esegue `spawnSync(process.execPath, ['--test', f], {stdio: 'inherit'})` senza shell;
  - esce con il primo codice diverso da zero;
  - esce con 2 se non riceve file;
  - I11: se è impostata `UB_BAIL_LOG` (percorso assoluto, fuori dalle copie di lavoro, scelto dal wrapper per file), scrive una riga di inizio e una di fine per ogni esecuzione con id univoco (pid + contatore), ognuna con una sola `fs.appendFileSync`.
- I11: il wrapper conta come timeout ogni inizio senza fine e scrive `mutation.timeouts`; vale `null` quando il comando è il canonico (`--all-tests`).
- I2: al mutator arriva sempre `--use-existing-coverage`, sull'lcov che il wrapper genera già.
- D7, A5: il filtro `tested-at` sparisce da `loadMutateDocs`. Le forme e gli esiti di un file valgono solo se vengono dall'invocazione per file di questa corsa: ci vogliono exit registrata, log per file in `output/logs/mutator-<n>.log` con sha256 in ricevuta e lo sha256 dello snapshot prima e dopo. Senza invocazione, il file resta con il sopravvissuto `missing` come oggi.
- I6, cache dello snapshot e dell'impronta:
  - se esiste `.caronte`, la cache è `.caronte/.metrics` come oggi;
  - altrimenti va in `<git rev-parse --git-common-dir>/caronte-ub-quality/`;
  - senza git non ci sono cache né riuso.

  La root resta pulita e il comportamento di M1-M12 non cambia. Il file `UB_BAIL_LOG` sta nella stessa cache o in `os.tmpdir()`, mai nella root.
- D5, A1: ricevuta `version: 2` con `host`, e con `files[i].mutation` per ogni sorgente analizzato dal mutator, nella forma definita dal contratto 01. `testCommand` resta il comando canonico, mentre `command` è quello effettivo per file.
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
  - Timeout (I11): B e C hanno `timeouts` = 0 per ogni file; un valore > 0 o `null` dà exit 1.
  - Selezione (I13): in B ogni file ha almeno un test in `tests.excluded` e almeno due in `tests.selected`.
  - Ogni ricevuta ha `host`, `startedAt` e `finishedAt`.
- DR1: il dryer gira su copie in `fs.mkdtempSync` fuori dalla root; `.js/.cjs/.mjs` diventano `.js.ts/.cjs.ts/.mjs.ts`, `.jsx` diventa `.jsx.tsx`, i file TS restano invariati. Invocazione: `dryer --root <tmp> --threshold 0.8 --min-lines 4 --min-nodes 20 --format edn <file nominati uno per uno>`. I percorsi dell'esito tornano ai nomi originali. `DRYER_EXT` e `supportsTool` comprendono la famiglia JS; la nota «dryer: non supporta» sparisce. `dry.edn` nasce in tmp e si copia in `output/logs/dry.edn`.
- DR2: il canarino `__caronteDryCanary__` (almeno 6 righe, più di 20 nodi) si appende solo alle copie dei file soggetto; in tmp si aggiunge `__caronte_canary__.ts`. Un soggetto è letto solo se il suo canarino (start-line maggiore delle righe originali) fa coppia con il file canarino; le coppie con un canarino si scartano. `node --check` via `spawnSync(process.execPath, ...)` su ogni soggetto `.js/.cjs/.mjs`, con exit in `nodeCheck`.
- DR4: soggetti = file di `review.json` con estensione in `SUPPORTED`, test compresi. Corpus = `git ls-files --cached --others --exclude-standard` filtrato sulle estensioni analizzabili, esclusi `.icm/`, `coverage/`, `target/`, `.metrics/`, `node_modules/` e le cartelle con un `.git` annidato; deduplica con `fs.realpathSync`; le copie byte per byte non si fondono.
- DR7, scrittura: oggetto `dry {threshold, minLines, minNodes, edn{path, sha256}, corpus{count, sha256}, analyzed[], pairs[], untouched}` con le sole coppie toccate (lati con `file`, `start`, `end`, `sha256` e id da `dryPairId` di `quality-receipt.cjs`, senza copie locali), e `tools.dryer {exit, log, logSha256}`.
- DR10: un soggetto fuori dalla famiglia JS/TS entra in `analyzed` con `canary:false` e `nodeCheck:null`; il check lo respinge.
- W3: le attese di `tests/ub-quality.test.cjs:517-524` (`--receipt` assoluto) usano separatori `\` dove il wrapper restituisce `/`; si corregge l'attesa (percorso POSIX), non il wrapper e senza indebolire l'asserzione.

## Chi scrive cosa
- Il worker (implementazione-sonnet o ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive i file esatti qui sotto. Nessuno è un file di controllo.
- Il coordinatore esegue la procedura di qualità e scrive `output/quality.json`, `output/review.json` e `output/qualita-veloce-001/handoff.md`. Poi lancia `icm.cjs check`.

## File esatti
- `tools/ub-quality/ub-quality.cjs` (modifica)
- `tools/ub-quality/bail-runner.cjs` (nuovo, è l'unico file nuovo)
- `tests/ub-quality.test.cjs` (modifica: test del wrapper, del bail runner, del dryer e correzione W3)
- `tests/ub-quality-metrics.test.cjs` (modifica: test sulla cache nel git common dir, sull'assenza di riuso senza git e sulla root pulita dopo il riuso)

## Criteri di accettazione
1. D1: il default, la precedenza opzione > variabile > default, gli errori d'uso e il valore di `--max-workers` nell'invocazione sono coperti da test.
2. D2: un test verifica le righe passate con una funzione toccata parzialmente, espanse in numeri singoli separati da virgola. Un file nuovo produce `full`; un `--lines` espanso oltre 8000 caratteri produce `full`.
3. D3, I4: un test copre ciascun caso: impronta uguale (`incremental`, `same`), test esteso per prefisso (`test-prefix`), test modificato in mezzo (`full`), dipendenza cambiata (`full`), impronta `null` (`full`), sorgente cambiato con resto uguale (`lines`, mai `incremental`).
3b. I9: dopo una corsa `lines`, l'incrementale ripassa lo stesso `--lines` e la ricevuta lo riporta; con funzioni toccate diverse da quelle coperte prima non c'è riuso.
4. D4: la selezione per file esclude un test non collegato e senza processi figli, mantiene un test che usa `spawn` e lancia un'invocazione per file. `--all-tests` disattiva la selezione e passa il comando canonico senza bail runner (I10). `mutation.tests` riporta selezionati ed esclusi.
5. Bail runner: l'ordine per dimensione, l'arresto al primo fallimento con il suo codice, l'exit 2 senza file e l'assenza di shell sono coperti da test. I11: con `UB_BAIL_LOG` il log ha inizio e fine per ogni esecuzione; un inizio senza fine produce `timeouts` = 1; con comando canonico `timeouts` è `null`.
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

## Regole dei test
Le fixture vanno in `fs.mkdtempSync` e si copiano con `cpSync` e `dereference: true`. Per il mutator si usa un finto binario nella fixture, come nei test attuali; il mutator reale non va eseguito nei test. Anche il dryer è un binario finto nella fixture che scrive un `dry.edn` noto (compresa la fixture «errore di sintassi, nessuna coppia»); il dryer reale non va eseguito nei test. I test devono passare con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root contenente symlink. Niente letture di file reali tramite il runner PTC e nessuna dipendenza nuova. Il worker esegue solo `node --test tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/02_wrapper-veloce --base <BASE_02>`, dove BASE_02 è il commit registrato all'inizio della fase, dopo il commit della fase 01.
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/qualita-veloce/02_wrapper-veloce --test-command "node --test tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" tools/ub-quality/ub-quality.cjs tools/ub-quality/bail-runner.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs
   ```
   Il comando usa il wrapper nuovo, quindi la ricevuta è v2 con dryer. `bail-runner.cjs`, essendo un file nuovo, deve risultare in `full` ed è soggetto per intero del dryer.
4. Con un mutante sopravvissuto nel codice toccato o un CRAP >= 10 il lavoro torna al worker. I mutanti equivalenti vanno motivati nell'handoff.
5. Per ogni coppia di `dry.pairs`: `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/02_wrapper-veloce --base <BASE_02> --equivalent <id>:<motivo>` (stessa base del punto 2, un `--equivalent` per id). Una duplicazione non motivabile torna al worker.
6. Handoff con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>` e gli id citati, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 02_wrapper-veloce`.

## Esclusioni
Restano fuori `quality-receipt.cjs` (chiuso in 01), i sorgenti di mutator, crapper e dryer in `UB_TOOLS_DIR`, percorso-leggero, `.metrics`, `coverage` e `target`.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto
- Motivi
- Comandi ed esiti (orchestratore), con i tempi della ricevuta
- Dryer: la riga di DR9 e gli id delle coppie con il motivo
- Mutanti
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- Se il mutator, con `--use-existing-coverage`, non rigenera la copertura. Si verifica nel log mutator della ricevuta (atteso: nessun comando di copertura avviato).
- Se `cli.py` accetta `--lines` insieme alla modalità since-last-run (I9). Se non lo accetta, I9 ricade su `lines`, mai su un incrementale senza righe.
- Se `fs.appendFileSync` di una riga corta resta atomica sotto Windows con più processi; l'id univoco permette di scartare righe malformate contandole come timeout.
- Il conteggio di `executed` dalle righe `LABEL file:line desc` del log.
- I `.jsx` del corpus non hanno `node --check` (rischio residuo DR); il costo del dryer sul repository intero è di circa 11 s.

## Criterio di arresto
La fase è chiusa quando il check di fase passa con ricevuta v2 e i criteri 1-12 (con 3b) sono coperti e l'handoff porta la riga `Dryer:`. Ci si ferma lì; le corse D8 appartengono alla fase 03.
