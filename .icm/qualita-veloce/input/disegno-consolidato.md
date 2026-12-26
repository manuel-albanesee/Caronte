# qualita-veloce: disegno consolidato

Base di lettura: HEAD 44e6f30, Node v22.23.5, 4 CPU. La catena parte quando la fase 03 di percorso-leggero è chiusa e finisce prima della sua fase 04 (04_banco). L'obiettivo è rendere mutator e crapper più veloci senza eliminare controlli: crapper sotto 10 e mutator restano obbligatori su ogni file di codice consegnato. Con la ricevuta v2 diventa obbligatorio anche il dryer (sezione «Dryer obbligatorio (DR1-DR12)»). Il disegno non ammette nessuna modalità che renda facoltativo un controllo. Prima del merge su main la catena corregge anche i test che falliscono su Windows (sezione «Test Windows (W1-W6)», fase 03b_test-windows).

## Decisioni (decisione-opus)

- D1 Parallelismo. Il wrapper passa al mutator `--max-workers N` con N = max(1, cpu-1) per default. L'opzione `--workers N` ha la precedenza sulla variabile `UB_MUTATOR_WORKERS`, e questa sul default. Un valore non intero o minore di 1 è un errore d'uso (exit 2). Il valore effettivo finisce nella ricevuta.
- D2 Righe. `--lines` riceve l'unione degli intervalli completi delle funzioni toccate, non solo le righe cambiate. Una funzione è toccata quando il suo intervallo [line, endLine] (forme del mutator, `defn/...`) interseca gli intervalli di `review.json` della fase. Un file nuovo, o senza intervalli noti, si muta per intero. `cli.py` accetta solo numeri di riga singoli separati da virgola (verificato), quindi il wrapper espande gli intervalli. Se l'argomento `--lines` espanso supera 8000 caratteri, si passa a `full` su ogni piattaforma, per stare sotto il limite della riga di comando di Windows con una soglia unica e verificabile.
- D3 Riuso. Il riuso dello snapshot è ammesso solo quando l'impronta coincide. L'impronta comprende la versione del mutator, il comando, i test, le dipendenze, la versione di Node e timeout-factor. In ogni altro caso si usa `--mutate-all`, e lo stesso vale quando l'impronta non è calcolabile.
- D4 Test per file. Per ogni sorgente il mutator riceve solo i test del comando canonico che lo raggiungono, con un'invocazione del mutator per file. Il comando effettivo è il bail runner (vedi I1). La selezione per riga è respinta.
- D5 Ricevuta v2. Per ogni file la ricevuta contiene un oggetto `mutation` con i campi `mode` (`full|incremental|lines`), `lines`, `fingerprint`, `workers`, `command`, `sites`, `killed`, `survived` e `uncovered`. `testCommand` resta il comando canonico. Le ricevute v1 restano accettate.
- D6 Il check respinge una ricevuta v2 nei casi seguenti:
  - una funzione toccata è fuori da `lines` (in modalità `lines`);
  - per una funzione toccata killed+survived+uncovered != sites;
  - in modalità `incremental` l'impronta ricalcolata differisce;
  - un file nuovo (assente alla base di `review.json`) non è in modalità `full`.
- D7 Il filtro `tested-at` di `loadMutateDocs` va sostituito: `metrics.write_results` riscrive `tested-at` su tutti gli snapshot, quindi la data non prova che il file sia stato rieseguito.
- D8 Confronto. Si eseguono tre corse sugli stessi file:
  - A = corsa sequenziale (`--max-workers 1 --mutate-all`, comando canonico);
  - B = metodo nuovo con `--mutate-all`;
  - C = B ripetuta senza modifiche.

  A e B devono avere gli stessi id con lo stesso esito per id. Un mutante ucciso in A e sopravvissuto in B fa fallire il confronto. Si usano file con meno di 60 siti, su una macchina scarica, e si registrano tempi e carico.

## Integrazioni dell'orchestratore

- I1 Node 22 non ha l'opzione bail. Un nuovo file `tools/ub-quality/bail-runner.cjs` esegue i file di test dal più corto (in byte) al più lungo con `spawnSync(process.execPath, ['--test', file])`, senza shell, e si ferma alla prima uscita diversa da zero restituendo quel codice. Senza file di test esce con codice 2.
- I2 Il wrapper genera già `coverage/lcov.info` con `node --test --experimental-test-coverage`, e il mutator riceve sempre `--use-existing-coverage`. Va verificato che oggi la copertura non venga rigenerata dal mutator (punto da verificare).
- I3 Impronta prudente. Il calcolo è una funzione condivisa esportata da `quality-receipt.cjs`. L'impronta comprende:
  - `mutator`: sha256 aggregato dei sorgenti del mutator in `UB_TOOLS_DIR`;
  - `command`: il comando effettivo;
  - `node`: `process.version`;
  - `timeoutFactor`;
  - `source`: sha256 del sorgente in prova (correzione 1: engine.py `_select`/`_carry_forward` riporta gli esiti delle funzioni con digest invariato anche quando un'altra funzione dello stesso file è cambiata);
  - `tests`: `{percorso: {size, sha256}}` per ogni test selezionato;
  - `deps`: sha256 aggregato dei file di codice e configurazione elencati da `git ls-files --cached --others --exclude-standard`.

  La modalità `incremental` è ammessa solo con sorgente identico. Se il sorgente è cambiato si usa `lines` (`--mutate-all` sulle funzioni toccate) oppure `full`. Da `deps` restano esclusi il sorgente sotto test (già coperto da `source`), `.icm/`, `docs/`, `doc/`, `coverage/`, `target/`, `.metrics/` e `*.md`. Senza git, o se un componente non è calcolabile, l'impronta è `null` e quindi non si riusa nulla. Un test resta nella mappa del file finché non è provato che non lo raggiunge.
- I4 Riuso dopo l'aggiunta di test. È ammesso solo se ogni file di test precedente è un prefisso esatto del nuovo (sha256 dei primi N byte, con N la dimensione salvata, uguale al valore salvato) e tutto il resto dell'impronta è invariato. La ricevuta lo dichiara in `mutation.reuse = {kind: "test-prefix", previous: <impronta precedente>}`. Il riuso con impronta identica si dichiara con `{kind: "same", previous}`. Qualsiasi altra modifica ai test forza `--mutate-all`.
- I5 Un timeout conta come ucciso. Per questo la ricevuta riporta `workers` e `timeoutFactor`.
- I6 L'impronta e lo snapshot non finiscono in Git. Se esiste `.caronte`, la cache resta `.caronte/.metrics` come oggi. Altrimenti va sotto `<git-common-dir>/caronte-ub-quality/`. Senza git non c'è cache né riuso. La root resta pulita come richiesto dai test M1 e M9.
- I7 `ub-quality.cjs` non è un file di controllo, `quality-receipt.cjs` sì: il worker lo scrive nel clone candidato e il coordinatore lo applica.
- I9 Incremental dopo lines. Una ripetizione incrementale senza `--lines` proverebbe tutti i siti del file mai provati. Per questo:
  - se la corsa precedente era `lines`, il wrapper ripassa le stesse righe e la ricevuta le riporta in `mutation.lines`;
  - il check applica "funzione toccata dentro `lines`" anche a `incremental` quando `lines` è presente;
  - se le funzioni toccate non coincidono con quelle coperte dalla corsa precedente, non c'è riuso e si usa `lines` o `full`.
- I10 Comando con `--all-tests`. Il mutator riceve direttamente il comando canonico, senza bail runner (corsa A di D8).
- I11 Timeout. `workers.py` registra un timeout come `killed` senza distinzione (verificato). Il bail runner scrive le righe di inizio e di fine di ogni esecuzione in un file indicato dal wrapper:
  - il percorso è assoluto e fuori dalle copie di lavoro, passato con la variabile `UB_BAIL_LOG`;
  - ogni riga è una singola `fs.appendFileSync` con id univoco, così più processi possono scrivere insieme;
  - un inizio senza fine conta come timeout.
  
  La ricevuta riporta `mutation.timeouts`, che vale `null` quando il comando è quello canonico.
- I12 Test per file in ricevuta. `mutation.tests = {selected: [...], excluded: [...]}`.
- I13 Confronto significativo. Il file del confronto si sceglie prima delle corse. Deve rispettare tre condizioni:
  - non contiene cicli che un mutante può rendere infiniti;
  - ha meno di 60 siti;
  - con il comando canonico ha almeno un test escluso dalla selezione e almeno due inclusi.
  
  `--compare` esce con 1 se B o C hanno `timeouts` > 0 o se la condizione sui test non vale.
- I8 La modifica di `quality-receipt.cjs`, `ub-quality.cjs` e dei loro test cambia i digest degli output di percorso-leggero 01 e la invalida. Per dipendenza e input si invalidano anche le fasi 02, 03, 04, 05 e 06. La rivalidazione è una fase esplicita (04_rivalidazione).

## Integrazioni dell'architetto (scostamenti motivati)

- A1 Oltre ai campi di D5, `mutation` contiene:
  - `forms`: `[{id, line, endLine, sites, killed, survived, uncovered}]`, per poter applicare D6 alle sole funzioni toccate;
  - `outcomes`: `{id: esito}`, con id = sha corto della chiave del mutante, per D8;
  - `executed`: siti eseguiti in questa invocazione, contati dalle righe `LABEL file:line desc` del log per file, per C;
  - `timeoutFactor`;
  - `reuse` (I4).

  La ricevuta v2 aggiunge inoltre `host = {cpus, loadavg}` per D8.
- A2 In C il mutator, in modalità since-last-run, riesegue i sopravvissuti. Per questo C deve eseguire esattamente tanti siti quanti sono i sopravvissuti di B: zero quando B non ne ha.
- A3 `deps` include anche i file non tracciati e non ignorati, per prudenza.
- A4 Il confronto D8 diventa deterministico con `ub-quality.cjs --compare A.json B.json C.json`.
- A5 Sostituzione di D7. Una forma è prova di esecuzione solo se viene dall'invocazione per file di questa corsa, con exit registrata e log per file con sha256 in ricevuta. Lo sha256 dello snapshot del file prima e dopo l'invocazione va in `mutation.snapshot = {before, after}`. Il filtro `tested-at` sparisce.
- A7 Fase 02 e confronto. La ricevuta della fase 02 nasce dal metodo non ancora confrontato. Un confronto fallito riapre la fase 02 e la sua ricevuta non vale più come evidenza. La fase 04 non parte senza un confronto superato.
- A6 Il commit base di ogni review lo registra l'orchestratore all'inizio della fase, senza scriverlo nei contratti.

## Dryer obbligatorio (DR1-DR12)

Decisione di decisione-opus, integrata con le misure dell'orchestratore (fatti P1-P8 in fondo alla sezione). Soglie fisse: score >= 0.8, almeno 4 righe, almeno 20 nodi. Valgono solo per le ricevute v2; le ricevute v1 restano accettate senza dryer.

- DR1 Copie e invocazione. Il wrapper copia i file da analizzare in una cartella `fs.mkdtempSync` fuori dalla root del repository, conservando i percorsi relativi. Suffissi delle copie:
  - `.js`, `.cjs`, `.mjs` diventano `.js.ts`, `.cjs.ts`, `.mjs.ts`;
  - `.jsx` diventa `.jsx.tsx`;
  - `.ts`, `.tsx`, `.mts`, `.cts` restano invariati.

  Invocazione: `dryer --root <tmp> --threshold 0.8 --min-lines 4 --min-nodes 20 --format edn <file nominati uno per uno>`. I percorsi nell'esito si riportano al nome originale togliendo il suffisso aggiunto. `DRYER_EXT` e `supportsTool` si estendono alla famiglia JS e la nota «dryer: non supporta» sparisce. `dry.edn` nasce nella root temporanea, mai nel repository. Test: un `.cjs` duplicato produce una coppia con score 1.00 e righe originali; `b.js` e `b.cjs` nella stessa cartella non collidono; `git status --porcelain` resta vuoto dopo la corsa.
- DR2 Prova di lettura. A ogni file soggetto (DR4) si appende nella copia la funzione canarino `__caronteDryCanary__` (almeno 6 righe e più di 20 nodi); nella root temporanea si aggiunge il file separato `__caronte_canary__.ts` con la stessa funzione. Un file soggetto conta come letto solo se nell'esito compare una coppia tra il suo canarino (start-line maggiore del numero di righe originali del file) e il file canarino. Le coppie che coinvolgono un canarino si scartano dall'esito. Il canarino si mette solo nei file soggetto: con 162 file le coppie canarino-canarino sarebbero 13296. Il wrapper esegue inoltre `node --check` (con `spawnSync(process.execPath, ...)`) su ogni `.js`, `.cjs`, `.mjs` dei soggetti e ne registra l'exit. Test: un file soggetto con errore di sintassi produce `canary:false` e `nodeCheck` diverso da 0, e il check fallisce; un file valido produce `canary:true`.
- DR3 Obbligo. Nella ricevuta v2 `tools.dryer` è obbligatorio; oggi `quality-receipt.cjs` lo controlla solo se presente. Le ricevute v1 restano invariate. Test: una v2 senza dryer è respinta; una v1 senza dryer passa.
- DR4 Soggetti e corpus.
  - Soggetti: i file di `review.json` con estensione in `SUPPORTED`, test compresi.
  - Corpus di confronto: `git ls-files --cached --others --exclude-standard` filtrato sulle estensioni analizzabili, esclusi `.icm/`, `coverage/`, `target/`, `.metrics/`, `node_modules/` e le cartelle che contengono un file o una cartella `.git` annidata (cloni). I duplicati si eliminano con `fs.realpathSync`. Le copie byte per byte non si fondono.

  Test: un test modificato che duplica un sorgente non modificato produce una coppia toccata; un symlink non raddoppia le coppie; un clone annidato con `.git` è escluso.
- DR5 Coppia toccata. Una coppia con score >= 0.8 è toccata quando uno dei suoi lati appartiene a un file soggetto e il suo intervallo interseca gli intervalli di `review.json` di quel file, oppure quando il file è nuovo (stessa regola di intersezione già usata per le voci toccate). Gli intervalli di `review.json` usano la numerazione del file corrente; una cancellazione pura produce `[riga, riga+1]`, che interseca la funzione che la conteneva. Le coppie preesistenti con entrambi i lati intatti contano solo nel totale `untouched`. Test: una coppia con un lato modificato richiede un motivo; una coppia intatta no; un file nuovo rende toccate tutte le sue coppie.
- DR6 Identità della coppia. `dryPairId(latoA, latoB) = sha256("dry\n" + pA + "\n" + hA + "\n" + pB + "\n" + hB).slice(0, 12)`, dove p è il percorso POSIX relativo alla root, h è lo sha256 del testo del lato normalizzato con `normEol`, e i due lati sono ordinati per (percorso, hash). La funzione è esportata da `quality-receipt.cjs` insieme al parser di `dry.edn`. Test: spostare le righe di un lato non cambia l'id; cambiare un carattere lo cambia; scambiare i lati non lo cambia.
- DR7 Ricevuta. La v2 ha un oggetto di primo livello `dry`:
  - `threshold`, `minLines`, `minNodes`;
  - `edn = {path: "<dir>/output/logs/dry.edn", sha256}`, con `dry.edn` copiato dalla root temporanea in `output/logs/`;
  - `corpus = {count, sha256}`, solo per audit;
  - `analyzed = [{file, ext, canary, nodeCheck}]`, con `nodeCheck` intero oppure `null` fuori dalla famiglia JS;
  - `pairs = [{id, score, touched: true, left: {file, start, end, sha256}, right: {...}}]`, solo le coppie toccate;
  - `untouched`: intero.

  `tools.dryer` mantiene `exit`, `log` e `logSha256`. I motivi delle coppie toccate passano da `quality-receipt.cjs review --equivalent <id>:<motivo>` e finiscono in `review.json`. Ordine obbligatorio della fase: run del wrapper, review con i motivi, handoff, check. Test: una v2 completa passa; un campo mancante o di tipo errato è respinto.
- DR8 Il check respinge una ricevuta v2, con un test negativo per ciascun punto, quando:
  1. `dry` o `tools.dryer` mancano, oppure l'exit del dryer è diverso da 0;
  2. `dry.edn` manca o il suo sha256 differisce da `dry.edn.sha256`;
  3. `threshold` > 0.8, `minLines` > 4 o `minNodes` > 20;
  4. un soggetto manca da `analyzed`, ha `canary !== true` oppure, se JS, `nodeCheck !== 0`;
  5. le coppie toccate ricalcolate da `dry.edn` e `review.json` differiscono da `dry.pairs`;
  6. lo sha256 di un lato appartenente a un soggetto differisce da quello delle righe correnti;
  7. l'id di una coppia toccata non è in `review.json` come equivalente motivato;
  8. un canarino compare in `dry.pairs`;
  9. la regola DR9 non è soddisfatta.

  Un esito vuoto del dryer non basta mai da solo: senza canarini letti il check fallisce.
- DR9 Riga nell'handoff. L'handoff è l'output della fase che si chiama `handoff.md`; se la fase non lo dichiara il check respinge con «handoff.md non dichiarato». Deve contenere una riga che inizia con `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 caratteri di dry.edn.sha256>`, con T, M e U uguali ai valori della ricevuta, e deve citare ogni id di `dry.pairs`. La riga è obbligatoria anche con 0 coppie. Non c'è circolarità: l'handoff non entra nella ricevuta. In modalità `--plan` DR9 non si applica, i punti 1-8 di DR8 sì. Test: riga assente; T diverso; id non citato; sha errato; caso valido con 0 coppie.
- DR10 Estensioni. Solo la famiglia JS/TS (`.js .cjs .mjs .jsx .ts .tsx .mts .cts`) riceve canarino e mappatura. Le altre estensioni di `SUPPORTED` (per esempio `.py .rs .go .java`) entrano in `analyzed` con `canary:false` e il check le respinge con «dryer: lettura non provabile per <ext>». Un test fissa che ogni estensione di `SUPPORTED` è mappata oppure respinta. Test: un `.py` modificato è respinto.
- DR11 Ripartizione nelle fasi.
  - 01_ricevuta-v2 (`quality-receipt.cjs` e il suo test): DR3, il controllo di DR5, l'export di DR6 con il parser di `dry.edn`, la validazione di DR7, DR8, DR9 e il rifiuto di DR10. La ricevuta della fase 01 resta v1, quindi DR non si applica al suo check.
  - 02_wrapper-veloce (`ub-quality.cjs` e il suo test): DR1, DR2, DR4, la scrittura di DR7 e la produzione di DR10. La fase chiude con una v2, quindi il suo handoff porta la riga `Dryer:`. `bail-runner.cjs` è nuovo e quindi soggetto per intero. I test usano un binario dryer finto che scrive un `dry.edn` noto, compresa la fixture «errore di sintassi, nessuna coppia».
  - 03b_test-windows: chiude con una v2, quindi coppie motivate e riga `Dryer:`.
  - 04_rivalidazione: rigenera in v2 percorso-leggero 01, 02 e 03, quindi coppie motivate e riga `Dryer:` verificata nei loro handoff.
- DR12 La prima chiusura di percorso-leggero 03, che avviene prima di questa catena, usa una ricevuta v1. Il suo handoff porta una riga non verificata `Dryer: non controllato (ricevuta v1); misura manuale ...`. La misura manuale si rifà dopo le correzioni in corso, non si copiano numeri fissati in precedenza. Nella rivalidazione (04_rivalidazione) 03 si rigenera in v2: W1 cambia `tests/light-path.test.cjs`, il cui sha256 è nella ricevuta v1, e il wrapper nuovo produce soltanto v2. La riga `Dryer:` verificata sostituisce allora «non controllato».

Fatti misurati dall'orchestratore:

- P1 Il dryer vede 788 funzioni su 788 nelle copie `.ts`: non serve una fase di misura dedicata.
- P2 Il canarino funziona con i parametri di DR1 (`--root` assoluto in tmp, cwd diversa, nomi di file relativi, exit 0) e non viene riconosciuto in un file con un errore di sintassi in testa.
- P3 Il canarino va solo nei file soggetto (DR2).
- P4 `dry.edn` contiene per ogni coppia `:score`, `:language`, `:left-nodes`, `:right-nodes` e due lati `{:file, :start-line, :end-line}`.
- P5 Gli intervalli di `review.json` seguono la numerazione corrente e una cancellazione pura dà `[riga, riga+1]` (DR5).
- P6 Tra i file JS tracciati non ci sono copie byte per byte.
- P7 Una corsa sull'intero repository dura circa 11 s.
- P8 La misura manuale di DR12 si rifà dopo le correzioni e vale solo per la prima chiusura di percorso-leggero 03.

Rischi residui dichiarati: i `.jsx` del corpus non hanno `node --check`; un motivo `--equivalent` è condiviso tra coppie con lo stesso id; il costo cresce con il corpus.

## Test Windows (W1-W6)

Fatti misurati dall'orchestratore sui log della CI della PR 19 (commit 44e6f30): Windows con Node 22 e 24 registra 94 fallimenti, Ubuntu è verde. L'utente ha chiesto di correggerli prima del merge su main.

- W1 `tests/light-path.test.cjs:15` imposta `GIT_CONFIG_GLOBAL: os.devNull`. Su Windows vale `\\.\nul` e Git risponde «unable to access '\\.\nul': Invalid argument» (circa 85 fallimenti). Il repository usa già `'NUL'` su win32 (`isolation.cjs:112`, `isolated-delivery.cjs:33`). La correzione riguarda solo il test.
- W2 `repository-setup.cjs:43` (`findExclude`) confronta `fs.realpathSync.native(top)` con `root` non canonicalizzata. Con un percorso 8.3 (`C:\Users\RUNNER~1\...`) i due valori non coincidono e la funzione restituisce `null` (7 fallimenti in `tests/repository-setup.test.cjs`). È un difetto del prodotto: anche `root` va canonicalizzata nel confronto. Se il valore restituito diventa il percorso lungo, l'attesa del test diventa canonica senza indebolirla. Serve un test di regressione eseguibile anche su Linux, con la root raggiunta da un symlink.
- W3 `tests/ub-quality.test.cjs:517-524` si aspetta separatori `\` dove il wrapper restituisce `/`. La correzione riguarda l'attesa del test. Il file appartiene già alla fase 02_wrapper-veloce, che ne fa un criterio.
- W4 `tests/caronte-bench-runner.test.cjs:1730` (`--remeasure`): il file ricostruito dal diff ha `\r\n` perché Git su Windows usa `core.autocrlf`. La ricostruzione in `tools/caronte-bench/bench.cjs` (`rebuildProject`, comandi Git) diventa deterministica con `core.autocrlf=false`. Serve un test che fallisce anche su Linux senza la correzione, impostando `core.autocrlf=true` con le variabili `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_n`/`GIT_CONFIG_VALUE_n`.
- W5 Dopo W1 possono emergere fallimenti finora nascosti. La fase 03b prevede un ciclo di correzione guidato dai log della CI Windows: ogni nuovo fallimento si corregge con la stessa regola (difetto di prodotto: correzione e regressione eseguibile su Linux; portabilità del test: correzione dell'attesa senza indebolirla). Un file fuori dagli output dichiarati ferma la fase con BLOCCATO, perché serve l'architetto per estendere il manifest.
- W6 Divieti e chiusura. Nessun test saltato, disattivato, marcato todo o condizionato a win32 per non fallire. È ammesso scegliere un valore di configurazione dipendente dalla piattaforma, come `'NUL'`, alla maniera del codice esistente. Crapper e mutator girano sul codice di prodotto modificato (`repository-setup.cjs`, `tools/caronte-bench/bench.cjs`); la ricevuta è v2 con dryer. Il verify della fase resta locale e deterministico. L'esito della CI Windows lo verifica l'orchestratore dopo la pubblicazione e resta una voce aperta nell'handoff finché non è verde: è condizione per il merge su main, non per il check.
