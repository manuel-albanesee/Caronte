# Fase 01 - ricevuta-v2

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: `.icm/qualita-veloce/input/disegno-consolidato.md` (D5, D6, I3, I4, I5, I9, I11, I12, A1, A5).
Precondizione: percorso-leggero 03_policy-integration chiusa con ricevuta valida (`node .claude/routing/icm.cjs status .icm/percorso-leggero/run.json`). Se non lo è, la fase non parte: BLOCCATO.

## Obiettivo
`quality-receipt.cjs check`, in modalità di fase e `--plan`, accetta le ricevute v1 senza cambi di comportamento e le ricevute v2 con le regole D6. Verifica il riuso dichiarato e esporta la funzione d'impronta che userà il wrapper nella fase 02.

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
- log per file con sha256 diverso.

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

## Criterio di arresto
La fase è chiusa quando il check di fase passa con ricevuta v1 valida e i criteri 1-6 sono coperti da test. Ci si ferma lì.
