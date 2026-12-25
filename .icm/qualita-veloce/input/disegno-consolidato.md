# qualita-veloce: disegno consolidato

Base di lettura: HEAD 44e6f30, Node v22.23.5, 4 CPU. La catena parte quando la fase 03 di percorso-leggero è chiusa e finisce prima della sua fase 04 (04_banco). L'obiettivo è rendere mutator e crapper più veloci senza eliminare controlli: crapper sotto 10 e mutator restano obbligatori su ogni file di codice consegnato. Il disegno non ammette nessuna modalità che renda facoltativo un controllo.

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
