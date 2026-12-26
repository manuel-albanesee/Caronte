# Fase 01 - ricevuta-v2

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: `.icm/qualita-veloce/input/disegno-consolidato.md` (D5, D6, I3, I4, I5, I9, I11, I12, A1, A5; dryer: DR3, DR5, DR6, DR7, DR8, DR9, DR10, ripartiti da DR11).
Precondizione: percorso-leggero 03_policy-integration chiusa con ricevuta valida (`node .claude/routing/icm.cjs status .icm/percorso-leggero/run.json`). Se non lo è, la fase non parte: BLOCCATO.

## Obiettivo
`quality-receipt.cjs check`, in modalità di fase e `--plan`, accetta le ricevute v1 senza cambi di comportamento e le ricevute v2 con le regole D6. Verifica il riuso dichiarato e esporta la funzione d'impronta che userà il wrapper nella fase 02. Nelle ricevute v2 rende obbligatorio il dryer e ne controlla l'esito (DR3, DR5-DR10); esporta `dryPairId` e il parser di `dry.edn` per il wrapper.

## Scelte confermate
- D5 e A1: struttura v2. `version: 2`, `host {cpus, loadavg}`, e per ogni file di codice `files[i].mutation`, che contiene:
  - `mode`, `lines`, `fingerprint`, `workers`, `timeoutFactor`, `command`;
  - `sites`, `killed`, `survived`, `uncovered`, `executed`;
  - `forms[]`, `outcomes{}`, `snapshot {before, after}`, `log {path, sha256}`, `exit`;
  - `reuse` (facoltativo);
  - `timeouts`: intero >= 0, oppure `null` quando `command` è il canonico (I11);
  - `tests {selected, excluded}`: array di percorsi POSIX disgiunti la cui unione è l'insieme dei test del comando canonico (I12).
  
  `testCommand` resta il comando canonico.
- D6, sulle funzioni toccate, cioè le forme il cui [line, endLine] interseca gli intervalli del file in `review.json`. Il check respinge:
  - una funzione toccata fuori da `lines` in modalità `lines`, e in modalità `incremental` quando `lines` è presente (I9);
  - killed+survived+uncovered != sites per una funzione toccata;
  - un'impronta ricalcolata diversa in modalità `incremental`, compreso il campo `source` (sorgente cambiato: incremental vietato);
  - un file assente alla base di `review.json` con modalità diversa da `full`.
- Il check respinge anche:
  - `mode` fuori da `full|incremental|lines`;
  - `workers` non intero o minore di 1;
  - un `log.sha256` diverso dal log presente;
  - `exit` non numerica;
  - `timeouts` non `null` con `command` uguale al canonico, oppure non intero >= 0 con un comando diverso;
  - `tests.selected` e `tests.excluded` sovrapposti o non array.
- I4: `reuse.kind` vale `same` (impronta identica a `previous`) oppure `test-prefix`. Con `test-prefix`, per ogni test in `previous.tests` lo sha256 dei primi `size` byte del file corrente deve essere uguale a quello salvato, e tutti gli altri campi dell'impronta devono restare uguali. Qualsiasi altro caso fa fallire il check.
- I3: funzione esportata, per esempio `fingerprint({root, source, tests, command, timeoutFactor, toolsDir, spawn})`. Restituisce l'oggetto `{mutator, source, command, node, timeoutFactor, tests, deps}`, dove `source` è lo sha256 del sorgente sotto test oppure `null` se git non risponde o i sorgenti del mutator non sono leggibili. La regola di esclusione di `deps` è quella di I3, i percorsi sono POSIX e l'ordinamento è stabile. Il nome effettivo si dichiara nell'handoff.
- DR3: in v2 `tools.dryer` è obbligatorio (oggi `quality-receipt.cjs:345` lo aggiunge solo se presente). In v1 nulla cambia: `tools.dryer` resta facoltativo.
- DR6: export di `dryPairId(latoA, latoB)` = `sha256("dry\n"+pA+"\n"+hA+"\n"+pB+"\n"+hB).slice(0,12)`, con percorsi POSIX relativi alla root, h = sha256 del testo del lato normalizzato con `normEol`, lati ordinati per (percorso, hash). Export del parser di `dry.edn` (coppie con `:score`, `:language`, `:left-nodes`, `:right-nodes` e lati `{:file, :start-line, :end-line}`), senza dipendenze nuove. I nomi effettivi si dichiarano nell'handoff.
- DR7: validazione dell'oggetto di primo livello `dry`: `threshold`, `minLines`, `minNodes` numerici; `edn {path, sha256}`; `corpus {count, sha256}` (solo audit, non ricalcolato); `analyzed[{file, ext, canary, nodeCheck}]` con `nodeCheck` intero o `null`; `pairs[{id, score, touched:true, left{file,start,end,sha256}, right{...}}]`; `untouched` intero. Un campo mancante o di tipo errato fa fallire il check. I motivi delle coppie passano da `review --equivalent <id>:<motivo>` (opzione già esistente).
- DR5: il check ricalcola le coppie toccate da `dry.edn` (score >= 0.8) e da `review.json`: è toccata la coppia con un lato in un file soggetto il cui intervallo interseca gli intervalli del file, oppure con un lato in un file nuovo (stessa intersezione delle voci toccate). Soggetti: i file di `review.json` con estensione in `SUPPORTED`, test compresi.
- DR8: in v2 il check respinge, con un motivo leggibile per ciascun punto: 1) `dry` o `tools.dryer` assenti o exit del dryer diverso da 0; 2) `dry.edn` assente o sha256 diverso; 3) `threshold` > 0.8, `minLines` > 4 o `minNodes` > 20; 4) soggetto assente da `analyzed`, `canary !== true` o, per `.js .cjs .mjs`, `nodeCheck !== 0`; 5) coppie toccate ricalcolate diverse da `dry.pairs`; 6) sha256 di un lato soggetto diverso dalle righe correnti; 7) id di coppia toccata senza equivalente motivato in `review.json`; 8) un canarino (`__caronteDryCanary__` o `__caronte_canary__.ts`) in `dry.pairs`; 9) DR9 non soddisfatta. Un esito vuoto del dryer non basta: senza canarini letti il check fallisce (punto 4).
- DR9: in modalità di fase l'handoff è l'output della fase con nome `handoff.md`; se manca dal manifest il check respinge con «handoff.md non dichiarato». L'handoff deve contenere una riga che inizia con `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>`, con T = `dry.pairs.length`, M = coppie motivate in `review.json`, U = `dry.untouched`, e citare ogni id di `dry.pairs`. Obbligatoria anche con 0 coppie. In `--plan` DR9 non si applica, i punti 1-8 sì.
- DR10: solo `.js .cjs .mjs .jsx .ts .tsx .mts .cts` hanno canarino e mappatura. Un soggetto con un'altra estensione di `SUPPORTED` (per esempio `.py`) è respinto con «dryer: lettura non provabile per <ext>».

## Chi scrive cosa
- Il worker (implementazione-sonnet o ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato `.claude/routing/quality-receipt.cjs` (file di controllo) e `tests/quality-receipt.test.cjs`.
- Il coordinatore applica `quality-receipt.cjs` ed esegue la procedura di qualità. Scrive `output/quality.json`, `output/review.json` e `output/qualita-veloce-001/handoff.md`, poi lancia `icm.cjs check`.

## File esatti
- `.claude/routing/quality-receipt.cjs` (modifica)
- `tests/quality-receipt.test.cjs` (modifica)
- Nessun altro file. `ub-quality.cjs` resta invariato: la ricevuta di questa fase è ancora v1 e prova la compatibilità.

## Criteri di accettazione
1. Le ricevute v1 esistenti passano come prima: tutti i test attuali di `tests/quality-receipt.test.cjs` restano verdi senza modifiche alle asserzioni.
2. Una v2 corretta passa nelle modalità `full`, `lines` e `incremental` (con impronta ricalcolata uguale), e in `incremental` con `lines` che contiene le funzioni toccate.
3. Ogni regola D6 ha un test che la fa fallire con un motivo leggibile.
4. Il riuso `same` e `test-prefix` passano quando sono corretti. Falliscono con un byte cambiato nel prefisso, con un test rimosso e con un campo d'impronta diverso.
5. La funzione d'impronta cambia quando cambiano un test, una dipendenza tracciata, un file non tracciato e non ignorato, il comando, `timeoutFactor`, la versione di Node simulata o i sorgenti del mutator. Cambia anche per una modifica al sorgente sotto test (campo `source`, correzione 1: engine.py riporta gli esiti delle funzioni con digest invariato). Non cambia per modifiche a `.icm/` o a file `*.md`. Restituisce `null` senza git.
6. Compatibilità Windows: niente shell e niente separatori fissi nei confronti di percorso.
7. Dryer obbligatorio solo in v2 (DR3): una v2 senza `tools.dryer` o senza `dry` è respinta; una v1 senza dryer passa come prima.
8. Una v2 completa con dryer (fixture `dry.edn` nota, canarini letti, coppie toccate motivate, riga `Dryer:` corretta) passa sia con 0 coppie sia con almeno una coppia toccata (DR7).
9. Ogni punto 1-9 di DR8 ha un test negativo che fa fallire il check con un motivo leggibile, e in `--plan` DR9 non è richiesta mentre i punti 1-8 restano (DR8, DR9).
10. `dryPairId` è stabile allo spostamento delle righe e allo scambio dei lati e cambia con un carattere diverso; il parser legge una fixture `dry.edn` reale con lati e score (DR6). Una coppia con un lato modificato richiede un motivo, una coppia intatta conta solo in `untouched`, un file nuovo rende toccate tutte le sue coppie (DR5).
11. Ogni estensione di `SUPPORTED` è mappata alla famiglia JS/TS oppure respinta con «dryer: lettura non provabile per <ext>»: un test lo fissa sull'insieme intero (DR10).

## Casi negativi obbligatori
Un test per ciascuno dei casi seguenti:
- v2 con `mode` ignoto;
- `workers` uguale a 0;
- somma degli esiti diversa da `sites` in una funzione toccata;
- funzione toccata fuori da `lines`;
- file nuovo in `lines`;
- `incremental` con impronta diversa;
- `incremental` con sorgente cambiato e il resto dell'impronta uguale;
- `incremental` con `lines` presente e una funzione toccata fuori da `lines`;
- `timeouts` numerico con comando canonico e `timeouts` negativo;
- `tests.selected` e `tests.excluded` sovrapposti;
- `test-prefix` falso;
- log per file con sha256 diverso;
- v2 senza `tools.dryer` (respinta) e v1 senza dryer (accettata) (DR3);
- `dry` con un campo mancante e con un campo di tipo errato (DR7);
- DR8.1 exit del dryer 1; DR8.2 `dry.edn` assente e sha256 alterato; DR8.3 `threshold` 0.9, `minLines` 5, `minNodes` 21; DR8.4 soggetto assente da `analyzed`, `canary:false` (fixture «errore di sintassi, nessuna coppia») e `nodeCheck` 1; DR8.5 una coppia toccata tolta da `dry.pairs`; DR8.6 lato soggetto con sha256 diverso dalle righe correnti; DR8.7 coppia toccata senza `--equivalent`; DR8.8 canarino in `dry.pairs`; DR8.9 riga `Dryer:` assente;
- DR9: `handoff.md` non dichiarato; T diverso dalla ricevuta; id non citato; sha di `dry.edn` errato; caso valido con 0 coppie (positivo);
- DR10: soggetto `.py` modificato respinto.

## Regole dei test
Le fixture vanno in `fs.mkdtempSync` e si copiano con `cpSync` e `dereference: true`. I test devono passare con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root contenente symlink. Niente letture di file reali tramite il runner PTC e nessuna dipendenza nuova. Il worker esegue solo `node --test tests/quality-receipt.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/01_ricevuta-v2 --base <BASE_01>`, dove BASE_01 è il commit registrato all'inizio della fase.
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/qualita-veloce/01_ricevuta-v2 --test-command "node --test tests/quality-receipt.test.cjs" .claude/routing/quality-receipt.cjs tests/quality-receipt.test.cjs
   ```
4. Con un mutante sopravvissuto nel codice toccato o un CRAP >= 10 il lavoro torna al worker. I mutanti equivalenti vanno motivati nell'handoff.
5. Handoff, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 01_ricevuta-v2`.

## Esclusioni
Restano fuori da questa fase il wrapper, il bail runner, la cache, percorso-leggero e i tool di terze parti.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto
- Motivi
- Comandi ed esiti (orchestratore)
- Mutanti
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- Se l'impronta in `check` può leggere i sorgenti del mutator in `UB_TOOLS_DIR`. Se non può, la v2 `incremental` fallisce, ed è l'esito voluto.
- Se la ricevuta di percorso-leggero 03 passa ancora con il checker nuovo.
- Come `check` conta M (coppie motivate) quando lo stesso id compare in più coppie: il motivo `--equivalent` è condiviso per id (rischio residuo DR).

## Criterio di arresto
La fase è chiusa quando il check di fase passa con ricevuta v1 valida e i criteri 1-11 sono coperti da test. DR non si applica al check di questa fase, perché la sua ricevuta è v1 (DR11). Ci si ferma lì.
