# Fase 03 - confronto

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: D2, D8, I10, I11, I12, I13, A2, A4 e A7 in `.icm/qualita-veloce/input/disegno-consolidato.md`. Dipende da 02_wrapper-veloce.

## Obiettivo
Questa fase dimostra che il metodo nuovo dà gli stessi esiti del metodo sequenziale e che la ripetizione senza modifiche riusa lo snapshot. Registra anche tempi e carico. È una fase di misura: non modifica codice.

## Correzione del contratto (secondo tentativo)
Il primo tentativo ha seguito la versione precedente di questo contratto. Questa versione la corregge perché mancava una precondizione, non per cambiare un esito.
- Il primo tentativo ha usato il file `.claude/routing/isolation-guard.cjs` (26 siti). I test selezionati erano `isolation-enforce`, `isolation-wiring` e `isolation-candidate`; `caronte-home` era escluso. Risultati:
  - A (sequenziale): 265 s;
  - B (3 worker): 155 s;
  - C: 160 s, con `mode: full`.

  A, B e C hanno dato 24 `killed` e 2 `survived`, con gli stessi id. `--compare` è uscito con 1 per due motivi, entrambi su C: «atteso mode incremental» e «executed 26 diverso dai sopravvissuti di B (2)».
- La causa è verificata nel codice. `planMode` restituisce `full` quando `rangesOf(review, rel)` non è un array, e le cartelle `--receipt` temporanee non contenevano `output/review.json`. Il contratto della fase 02 prevede proprio questo («mode: full ... manca review.json», D2): la fase 02 si è comportata come specificato, quindi questo caso non riapre la fase 02 per A7. In una fase ICM reale `review.json` esiste sempre prima della corsa del wrapper; il contratto precedente non lo preparava, quindi C non poteva riusare nulla.
- Le impronte di B e C del primo tentativo coincidevano, e A e B erano concordi. Il file scelto resta quindi `.claude/routing/isolation-guard.cjs` (I13: non si cambia file dopo aver visto un esito), con lo stesso comando composto e gli stessi test selezionati ed esclusi.
- Si rieseguono tutte e tre le corse, A, B e C, in quest'ordine, in cartelle di ricevuta nuove. Si rifanno anche A e B per due motivi:
  - le tre corse devono avere la stessa precondizione, cioè lo stesso `review.json`;
  - la C del primo tentativo ha riscritto stato e snapshot, quindi una C da sola non verrebbe «subito dopo B».
- Le ricevute del primo tentativo, conservate fuori dal repository, restano evidenza e non diventano output della fase. Se l'orchestratore ne fornisce il percorso nel brief, l'handoff confronta id ed esiti dei mutanti delle nuove A e B con quelli del primo tentativo. Una divergenza significa BLOCCATO, segnalata come possibile non determinismo, senza ulteriori corse. Se le ricevute non sono disponibili, l'handoff lo dichiara.
- Per tutto il resto la regola resta: nessuna corsa si ripete per ottenere un esito diverso. Dopo il primo tentativo era ammesso solo questo secondo. Un terzo tentativo è ammesso solo con le condizioni della sezione seguente.

## Terzo tentativo (dopo la riapertura A7 della fase 02)
- Secondo tentativo, eseguito con questo contratto.
  - Preparazione e file: la stessa preparazione e lo stesso file. `review.json` era identico nelle tre cartelle `$R`, con `ranges: [[36,36]]`.
  - Risultati:
    - A: 280 s, 1 worker, `mode: full`;
    - B: 150 s, 3 worker, `mode: full`, timeout 0;
    - C: 96 s, `mode: incremental`, riuso `same`, timeout 0.
  - A, B e C hanno dato 24 `killed`, 2 `survived` e 0 `uncovered`.
  - `--compare` è uscito con 1 e un solo motivo: «C .claude/routing/isolation-guard.cjs: executed 26 diverso dai sopravvissuti di B (2)».
- La precondizione era soddisfatta, quindi vale A7: la fase 02 si è riaperta.
  - La causa è nel wrapper. `mutationOf` contava le righe di esito del log, che comprendono anche gli esiti riportati dallo storico.
  - Il registro del bail runner (`UB_BAIL_LOG`) contava invece 4 avvii in C, cioè 2 siti eseguiti più 2 avvii fissi, e 28 avvii in una corsa completa. Le righe di esito erano 26 in entrambi i casi.
  - La correzione è la decisione R1-R5 del contratto 02 (sezione «Riapertura A7»). `executed` si misura dal registro, non dalle righe del log. Se la misura manca vale `null`, e il confronto fallisce.
- Il terzo tentativo è ammesso solo dopo che la fase 02 si è richiusa: check di fase valido con ricevuta v2 e criteri 16-16e coperti. Prima di quel momento non si lancia nessuna corsa.
- Il terzo tentativo usa lo stesso file `.claude/routing/isolation-guard.cjs`, lo stesso comando canonico, gli stessi test selezionati ed esclusi e lo stesso script di preparazione della sezione «Scelte confermate». Si eseguono di nuovo:
  - la preparazione, con cartelle `P` e `R` nuove;
  - le tre corse A, B e C, in quest'ordine.

  Le cartelle `$R` dei tentativi precedenti non si riusano. Si rifanno anche A e B, per gli stessi motivi del secondo tentativo: la stessa precondizione per tutte e tre le corse, e C subito dopo B. Il wrapper corretto deve inoltre produrre le tre ricevute.
- La preparazione riscrive `output/review-preparata.json` con lo stesso script. Il file nuovo deve avere gli stessi intervalli `[[36,36]]`; se differiscono, BLOCCATO prima delle corse. `output/A.json`, `output/B.json` e `output/C.json` si sostituiscono con le ricevute del terzo tentativo.
- Esito atteso, non garantito, che non si corregge a mano:
  - `executed` di C è uguale ai sopravvissuti di B, cioè 2 se B ripete 24/2;
  - `executed` di A e B è uguale ai siti coperti.

  Se una ricevuta ha `executed` `null`, oppure il wrapper stampa `executed non misurabile`, il confronto è fallito. La fase si ferma con BLOCCATO e riporta la riga e il registro, senza altre corse.
- Le ricevute dei due tentativi precedenti, se l'orchestratore ne fornisce i percorsi, servono al confronto di id ed esiti dei mutanti, con la stessa regola del secondo tentativo: una divergenza significa BLOCCATO.
- Il terzo tentativo è l'ultimo ammesso senza una nuova correzione. Se `--compare` esce di nuovo con 1, la regola A7 riapre la fase 02 con i nuovi motivi come evidenza. Una quarta serie richiede una nuova correzione, registrata in un contratto aggiornato. Nessuna corsa si ripete per ottenere un esito diverso.

## Scelte confermate
- I13, scelta del file. Il file è `.claude/routing/isolation-guard.cjs`, scelto nel primo tentativo prima delle corse e mantenuto. Le regole restano verificate e motivate nell'handoff:
  - meno di 60 siti;
  - nessun ciclo con condizione o incremento mutabile (solo `for...of` su un array costante);
  - con il comando canonico, almeno un test escluso e almeno due inclusi.

  La macchina deve essere scarica (nessun altro mutator o suite in corso) e prima di ogni corsa si annota `loadavg`.
- Il comando canonico è lo stesso del primo tentativo ed è identico in A, B e C. È la forma `node --test <file di test>`, con i tre test che raggiungono il sorgente più il test escluso (`caronte-home`); i percorsi esatti si scrivono nell'handoff. Non si aggiungono test nuovi.
- Preparazione di `review.json`, prima delle corse e una volta sola. La procedura riproduce il percorso reale di una fase ICM: un commit base, il file corrente diverso dalla base e `quality-receipt.cjs review`, che scrive gli intervalli. Nessun intervallo si scrive a mano. Il file ha un solo commit (130897e), quindi con una base del repository darebbe `new` oppure nessun intervallo; serve una base di prova in un clone temporaneo. Comandi esatti, in bash dalla root del repository (verificati: producono `ranges: [[36,36]]` per il file scelto, con sha256 uguale a quello del file corrente):

  ```bash
  set -eu
  cd /home/user/Caronte
  F=.claude/routing/isolation-guard.cjs
  git diff --quiet HEAD -- "$F"
  P=$(mktemp -d)
  R=$(mktemp -d)
  git clone -q --no-hardlinks "$PWD" "$P/clone"
  node -e 'const fs=require("fs"),p=process.argv[1],a="&& local.CARONTE_ISOLATION",s=fs.readFileSync(p,"utf8");if(s.split(a).length!==2)throw new Error("riga 36 non trovata");fs.writeFileSync(p,s.replace(a,"|| local.CARONTE_ISOLATION"))' "$P/clone/$F"
  git -C "$P/clone" -c user.name=prova -c user.email=prova@invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -qam "base di prova 03"
  git -C "$P/clone" checkout -q HEAD~1 -- "$F"
  mkdir -p "$P/fase/stage"
  node -e 'const fs=require("fs"),d=process.argv[1];fs.writeFileSync(d+"/run.json",JSON.stringify({version:1,runId:"prova-03",stages:[{id:"prova",contract:d+"/stage/CONTEXT.md",inputs:[],outputs:[".claude/routing/isolation-guard.cjs"],dependsOn:[]}]},null,2))' "$P/fase"
  CLAUDE_PROJECT_DIR="$P/clone" node .claude/routing/quality-receipt.cjs review "$P/fase/stage" --base HEAD
  node -e 'const fs=require("fs"),{sha256Text}=require("./.claude/routing/quality-receipt.cjs"),r=JSON.parse(fs.readFileSync(process.argv[1],"utf8")),f=(r.files||[]).find(x=>x.path===process.argv[2]),ok=!!f&&Array.isArray(f.ranges)&&f.ranges.length>0&&f.ranges.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger))&&f.sha256===sha256Text(fs.readFileSync(process.argv[2]));console.log(JSON.stringify({ok,ranges:f&&f.ranges}));process.exit(ok?0:1)' "$P/fase/stage/output/review.json" "$F"
  for X in A B C; do mkdir -p "$R/$X/output"; cp "$P/fase/stage/output/review.json" "$R/$X/output/review.json"; done
  mkdir -p .icm/qualita-veloce/03_confronto/output
  cp "$P/fase/stage/output/review.json" .icm/qualita-veloce/03_confronto/output/review-preparata.json
  echo "P=$P R=$R"
  ```

  Che cosa fa la procedura:
  - Il commit di prova esiste solo nel clone. Cambia la riga 36 (`&&` in `||`, dentro `loadIsolation`), poi il file del clone torna identico a quello del repository.
  - `quality-receipt.cjs review` calcola l'intervallo con `git diff` tra la base di prova e il file corrente.
  - Il controllo `node -e` fallisce se gli intervalli non sono numerici o se lo sha256 non coincide con il file del repository.

  Se un comando esce con un codice diverso da 0, la fase si ferma con BLOCCATO e riporta l'output. Il repository non si modifica: l'unica scrittura in `.icm/` è la copia in `output/review-preparata.json`. `P` resta fino a fine fase e si cita nell'handoff.
- Effetto atteso, verificato con `planMode` e `mutatorArgs` esportati da `ub-quality.cjs`, senza lanciare il mutator:
  - A e B restano `full` per `--full`, e B salva lo stato con `lines: null`.
  - C trova intervalli numerici, l'impronta di B e lo stato di B, quindi va in `mode: incremental` con `--use-existing-coverage --since-last-run`.
  - Senza `review.json` C tornerebbe `full`, come nel primo tentativo.
- Le ricevute vanno nelle cartelle assolute `$R/A`, `$R/B` e `$R/C` create dalla preparazione. Ognuna contiene già lo stesso `output/review.json`, che resta lì per tutta la corsa e non si modifica né si cancella. Le cartelle del primo tentativo non si riusano.
- Le tre corse, eseguite in quest'ordine e senza altri mutator in mezzo, sono, con `<CMD>` il comando canonico:
  - A: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --workers 1 --full --all-tests --test-command "<CMD>" --receipt "$R/A" .claude/routing/isolation-guard.cjs` (il mutator riceve il comando canonico senza bail runner, I10);
  - B: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --full --test-command "<CMD>" --receipt "$R/B" .claude/routing/isolation-guard.cjs`, con worker di default (3 su 4 CPU), oppure `--workers 2` se il default fosse 1;
  - C: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "<CMD>" --receipt "$R/C" .claude/routing/isolation-guard.cjs`, cioè lo stesso comando di B senza `--full`, subito dopo B e senza modifiche ai file.
- `$R/A/output/quality.json`, `$R/B/output/quality.json` e `$R/C/output/quality.json` si copiano senza modifiche in `output/A.json`, `output/B.json` e `output/C.json`.

## Chi scrive cosa
- L'esecutore esegue preparazione e corse, copia le ricevute e scrive l'handoff. È implementazione-haiku (classe meccanica, CAPABILITY: write limitata a `.icm/qualita-veloce/03_confronto/output/`) oppure, in alternativa, l'orchestratore come ciclo di misura dedicato.
- Non si modificano codice, test né configurazione. Se `--compare` fallisce, la fase si ferma con BLOCCATO e riporta i motivi.
- A7, riapertura: se `--compare` fallisce con la precondizione soddisfatta (stesso `review.json` con intervalli numerici in `$R/A`, `$R/B` e `$R/C`), la fase 02 si riapre. Da quel momento la sua ricevuta non vale più come evidenza del metodo, anche se `icm.cjs status` la mostra valida. L'orchestratore:
  1. riprende la fase 02, con i motivi di `--compare` come evidenza;
  2. ne rifà la procedura di qualità e il check;
  3. poi ripete questa fase con lo stesso file.

  La fase 04 resta ferma finché questa fase non ha un check valido.

## File esatti
- `.icm/qualita-veloce/03_confronto/output/A.json`
- `.icm/qualita-veloce/03_confronto/output/B.json`
- `.icm/qualita-veloce/03_confronto/output/C.json`
- `.icm/qualita-veloce/03_confronto/output/review-preparata.json`
- `.icm/qualita-veloce/03_confronto/output/qualita-veloce-001/handoff.md`

## Criteri di accettazione
1. `mutation.timeouts` vale 0 per ogni file in B e in C (I11) e `mutation.tests` di B ha almeno un escluso e due selezionati per file (I12, I13): `--compare` lo verifica.
2. Il comando `node tools/ub-quality/ub-quality.cjs --compare .icm/qualita-veloce/03_confronto/output/A.json .icm/qualita-veloce/03_confronto/output/B.json .icm/qualita-veloce/03_confronto/output/C.json` esce con codice 0. In particolare C ha `mode: incremental`, la stessa impronta di B ed `executed` pari ai sopravvissuti di B. `--compare` e le condizioni A4 restano invariati.
3. L'handoff riporta, per A, B e C:
   - la durata (finishedAt - startedAt);
   - `loadavg` prima della corsa;
   - `workers`;
   - il `mode`;
   - i siti eseguiti;
   - lo speedup B/A e il rapporto C/B.

   Riporta inoltre il file con il numero di siti, i test selezionati ed esclusi, il motivo della scelta e gli intervalli di `review-preparata.json`.
4. `output/review-preparata.json` coincide byte per byte con `$R/A/output/review.json`, `$R/B/output/review.json` e `$R/C/output/review.json` (verificato con `cmp` e riportato nell'handoff), e i suoi intervalli sono numerici.
5. L'handoff dichiara entrambi i tentativi falliti, con i numeri e le cause:
   - il primo (265/155/160 s): motivi «atteso mode incremental» ed «executed 26 diverso dai sopravvissuti di B (2)», causa la mancanza di `review.json`;
   - il secondo (280/150/96 s, C `incremental` `same`, 24/2/0): motivo unico «executed 26 diverso dai sopravvissuti di B (2)», causa il conteggio dal log che comprende gli esiti dallo storico, corretto da R1-R5 nella fase 02.

   L'handoff riporta anche:
   - il motivo di ogni correzione;
   - il commit di chiusura della fase 02 dopo la riapertura;
   - l'esito del confronto con le ricevute dei tentativi precedenti, oppure la loro indisponibilità.
5b. Le tre ricevute del terzo tentativo hanno `executed` intero per ogni file. L'handoff riporta, per A, B e C, `executed` e il numero di siti coperti; per C riporta anche i sopravvissuti di B.
6. Nessun file del repository fuori da `output/` di questa fase risulta modificato (`git status --porcelain`).

## Casi negativi obbligatori
Le ricevute e `review.json` non si modificano a mano. Il confronto è fallito in questi casi:
- un mutante risulta `killed` in A e `survived` in B;
- B o C hanno timeout;
- C non è `incremental` pur avendo il `review.json` preparato;
- una ricevuta ha `executed` `null`, oppure `executed` di C differisce dai sopravvissuti di B.

In questi casi non si ripete la corsa per ottenere un esito diverso e non si cambia file. Se la preparazione non produce intervalli numerici, la fase si ferma con BLOCCATO prima delle corse.

## Regole dei test
Questa fase non scrive test e non esegue la suite completa.

## Procedura di qualità (orchestratore)
Non serve una ricevuta di qualità, perché non c'è codice consegnato. Il controllo è `--compare`, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 03_confronto`.

## Esclusioni
Restano fuori:
- le modifiche al wrapper, ai test, al mutator, a `quality-receipt.cjs` e a percorso-leggero;
- le corse su file con 60 o più siti;
- intervalli di `review.json` scritti a mano;
- commit di prova nel repository: i commit di prova si fanno solo nel clone temporaneo.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto (primo e secondo tentativo, con numeri, cause e correzioni: precondizione `review.json`; R1-R5 della fase 02)
- Motivi
- Comandi ed esiti (preparazione compresa, con `P` e `R`)
- Mutanti (sopravvissuti di B e loro riesecuzione in C; confronto con il primo tentativo)
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- Su Windows `loadavg` vale 0, quindi lì serve un'annotazione del carico diversa.
- La variabilità dei tempi: le corse sono singole e i tempi indicativi.
- Gli intervalli preparati influenzano anche le coppie del dryer considerate toccate. `--compare` non le confronta, quindi l'handoff si limita a segnalarle se cambiano.

## Criterio di arresto
La fase è chiusa quando `--compare` esce con 0 sulle ricevute del terzo tentativo e l'handoff è scritto. Il terzo tentativo parte solo dopo la nuova chiusura della fase 02. Se la preparazione fallisce o `--compare` esce con 1, BLOCCATO con i motivi, senza altri tentativi. Una nuova serie richiede una nuova correzione e un contratto aggiornato.
