# Fase 05 - distribuzione-kit

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: `.icm/qualita-veloce/input/disegno-consolidato.md`, I1 (il nuovo file `tools/ub-quality/bail-runner.cjs`) e la sezione «Dryer obbligatorio (DR1-DR12)» per la ricevuta v2. Dipende da 02_wrapper-veloce, che possiede `tools/ub-quality/ub-quality.cjs` e `tools/ub-quality/bail-runner.cjs`. È l'unica fase aggiunta per il difetto F1. I fallimenti Windows F2-F4 non sono qui: riaprono le fasi che possiedono i file, secondo W5 (vedi «Esclusioni»).

## Obiettivo
Correggere F1, un difetto di distribuzione. `install.cjs:22` dichiara `extraAssets = new Set(['tools/ub-quality/ub-quality.cjs', 'docs/Caronte_Autopilota.md'])`, ma `tools/ub-quality/ub-quality.cjs:13` esegue `require('./bail-runner.cjs')`. In un progetto installato il wrapper non parte («Cannot find module»), perché `kitAsset` (riga 23-24) e `presentExtraAssets` (riga 75-76, usata alla riga 138) non distribuiscono `tools/ub-quality/bail-runner.cjs`. Lo stesso vale per l'aggiornamento automatico: `auto-update.cjs:35` passa `...extraAssets` a `git ls-tree`. La correzione aggiunge il file all'insieme e una regressione generale: ogni `require` relativo di un asset distribuito deve risolversi in un file distribuito.

## Base
All'inizio della fase l'orchestratore registra BASE_05, il commit HEAD con l'albero pulito. Va registrato dopo l'ultima riapertura di 02_wrapper-veloce, se ce n'è una in corso. La review usa questa base.

## File esatti
- `install.cjs` (modifica: solo l'insieme `extraAssets` alla riga 22 e il relativo commento alla riga 21)
- `tests/kit-extra-assets.test.cjs` (modifica: elenco `extra` alla riga 15, titolo e attese di A10b, nuovo test A13)
- Output di stato: `.icm/qualita-veloce/05_distribuzione-kit/output/quality.json`, `review.json`, `logs/`, `qualita-veloce-001/handoff.md`

Nessun altro file. `tools/ub-quality/ub-quality.cjs`, `tools/ub-quality/bail-runner.cjs`, `auto-update.cjs`, `previous-files.json` e `tests/ptc-local-install.test.cjs` sono solo da leggere. Se servisse modificarli: BLOCCATO.

## Scelte confermate
- S1: `extraAssets` diventa `new Set(['tools/ub-quality/ub-quality.cjs', 'tools/ub-quality/bail-runner.cjs', 'docs/Caronte_Autopilota.md'])`. Restano solo percorsi esatti, nessun prefisso: `tools/ub-quality/altro.cjs` resta escluso.
- S2: nessun hash in `previous-files.json`. `bail-runner.cjs` è nuovo e non esiste nei kit installati, quindi l'installazione lo crea senza conflitti. `previous-files.json` appartiene a percorso-leggero 05_docs-rules.
- S3: la regressione generale A13 non elenca i file a mano. Parte da ogni asset di `extraAssets` con estensione `.cjs` o `.js` presente nel kit reale e legge le chiamate `require('<relativo>')` (stringa che comincia con `./` o `../`) con una regex sul sorgente. Risolve ogni percorso rispetto alla cartella dell'asset con `path.posix` e segue le dipendenze in modo transitivo, con un insieme di visitati. Per ogni percorso trovato verifica che `kitAsset(rel)` sia vero e che il file esista nel kit. Il messaggio dell'asserzione nomina l'asset che richiede e il file mancante. La chiusura comprende `.claude/routing/quality-receipt.cjs` e il suo `require('./delivery.cjs')`, già distribuiti come file di `.claude/`.

## Criteri di accettazione
- K1: `extraAssets` contiene esattamente i tre percorsi di S1. A10b («extraAssets esportato con i tre asset») confronta l'insieme ordinato con `extra` e verifica `kitAsset('tools/ub-quality/bail-runner.cjs') === true`. Restano tutte le asserzioni negative esistenti (`tools/ub-quality/altro.cjs` e `docs/Altro.md` esclusi).
- K2: A10 (installazione in un progetto temporaneo) copia anche `tools/ub-quality/bail-runner.cjs` con byte identici al kit. `ub-quality.cjs --check`, eseguito nel progetto installato, non produce «Cannot find module». A10 non cambia: cambia solo l'elenco `extra` che scorre.
- K3: A11 (`snapshotAt` dalla revisione Git) elenca anche `tools/ub-quality/bail-runner.cjs`. Lo copre l'elenco `extra` aggiornato, senza codice nuovo in `auto-update.cjs`.
- K4: il nuovo test A13 («require relativi degli asset extra risolti in file distribuiti») applica S3 e passa.
- K5, rosso prima della correzione: A10 e A13, eseguiti con `install.cjs` di BASE_05 (prima della modifica di S1) e il test nuovo, falliscono. A10 fallisce per «Cannot find module» e A13 nomina `tools/ub-quality/bail-runner.cjs`. Il worker riporta nell'handoff il comando e l'esito rosso. Se uno dei due passa senza la correzione, il test non prova il difetto: BLOCCATO.
- K6: `node --test tests/kit-extra-assets.test.cjs tests/ptc-local-install.test.cjs` passa su Linux. Nessun test rimosso, saltato o reso condizionale: `git diff <BASE_05> -- tests/kit-extra-assets.test.cjs` non contiene nuovi `skip`, `todo`, `only` né `process.platform`.
- K7: la ricevuta v2 della fase supera `quality-receipt.cjs check`. Crapper dà CRAP < 10 sulle funzioni toccate di `install.cjs`. Il mutator, sulle righe toccate di `install.cjs`, non lascia mutanti sopravvissuti senza motivo. Le coppie del dryer toccate sono motivate e l'handoff porta la riga `Dryer:`.
- K8: `git diff --name-only <BASE_05>`, limitato al codice, elenca solo `install.cjs` e `tests/kit-extra-assets.test.cjs`.

## Casi negativi obbligatori
- `kitAsset('tools/ub-quality/altro.cjs')` resta `false` (nessun prefisso `tools/ub-quality/`).
- A13 su un asset finto: un kit temporaneo creato con `kitCopy`, in cui una copia di `tools/ub-quality/ub-quality.cjs` riceve una riga in più `require('./non-distribuito.cjs')` e viene creato `tools/ub-quality/non-distribuito.cjs`. La funzione di chiusura di A13 applicata a quel kit lo segnala come non distribuito. La funzione di A13 prende la root come argomento, così vale sia per il kit reale sia per la copia.
- Le dipendenze `node:` e i moduli senza `./` o `../` sono ignorati, non segnalati.

## Comportamento Windows
- I percorsi si confrontano in forma POSIX: A13 usa `path.posix.join`/`path.posix.normalize` sui percorsi relativi al kit, come le chiavi di `extraAssets`. Per il file system usa `path.join(root, rel)`.
- Nessuna shell nei processi figli (`spawnSync(process.execPath, ...)` come in A10). Nessuna condizione `process.platform` che eviti un'asserzione. Nessun separatore `\` nelle attese.
- La regex di S3 accetta virgolette singole e doppie e gli spazi attorno all'argomento. Le terminazioni `\r\n` di un checkout Windows non cambiano il risultato.
- Fixture in `fs.mkdtempSync`, copie con `cpSync` e `dereference: true` (già fatto da `kitCopy`). Il test passa con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e con una root che contiene symlink.
- La CI Windows di questa fase si legge insieme a quelle di 03b e di percorso-leggero 04_banco (W5). Un fallimento in `install.cjs` o in `tests/kit-extra-assets.test.cjs` riapre questa fase.

## Regole dei test
Le variabili d'ambiente modificate si ripristinano in `finally` o in `t.after`. Nessuna dipendenza nuova, nessuna lettura di file reali tramite il runner PTC. Il worker esegue solo `node --test tests/kit-extra-assets.test.cjs tests/ptc-local-install.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/05_distribuzione-kit --base <BASE_05>`.
2. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/qualita-veloce/05_distribuzione-kit --test-command "node --test tests/kit-extra-assets.test.cjs tests/ptc-local-install.test.cjs" install.cjs tests/kit-extra-assets.test.cjs
   ```
3. Con un mutante sopravvissuto nelle righe toccate di `install.cjs` o un CRAP >= 10 il lavoro torna al worker. I mutanti equivalenti si motivano nell'handoff.
4. Per ogni coppia di `dry.pairs`: `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/05_distribuzione-kit --base <BASE_05> --equivalent <id>:<motivo>`. Una duplicazione che non si può motivare torna al worker.
5. Handoff con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>` e gli id citati, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 05_distribuzione-kit`.

## Esclusioni
- F2 (`tests/repository-setup.test.cjs`) riapre 03b_test-windows senza modificarne il contratto. Lo copre la scelta W2: l'attesa si calcola dal percorso canonico.
- F3 (`tests/ub-quality.test.cjs`) riapre 02_wrapper-veloce senza modificarne il contratto. Lo coprono W3 (criterio 12) e la compatibilità Windows (criterio 10).
- F4 (`tests/caronte-bench-runner.test.cjs`) riapre percorso-leggero 04_banco secondo il suo W5.
- F5 (hash 9b69fd9 di `validate-agent-brief.cjs` e `policy.json`) è già coperto dal criterio 8 di percorso-leggero 05_docs-rules: non si duplica qui.

## Limiti
- `install.cjs` è un output anche di altri run (per esempio ptc-v3 e residui) e un input di percorso-leggero 05_docs-rules. `tests/kit-extra-assets.test.cjs` è un output di kit-difetti. Le loro ricevute possono diventare non attuali e non si rigenerano in questa catena: l'handoff le elenca in «Limiti e voci da verificare».
- Il verify di percorso-leggero 05_docs-rules legge `install.cjs` (`['.claude/settings.json'` e `sidebarHashes` in `hashGroups`). Questa fase non tocca quelle righe.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto, Modificato, Corretto, Motivi;
- BASE_05;
- per ogni criterio K1-K8, il test o il comando che lo copre;
- Comandi ed esiti, compreso l'esito rosso di K5;
- Mutanti;
- Dryer (riga di DR9 e id motivati);
- Voci aperte (CI Windows);
- Limiti e voci da verificare.

## Da verificare (segnalare, non decidere)
- Se crapper segnala funzioni di `install.cjs` con CRAP >= 10 che contengono righe non toccate da questa fase. Vale solo per le funzioni toccate: se una funzione toccata supera la soglia, BLOCCATO con l'evidenza, senza rifattorizzare fuori perimetro.

## Criterio di arresto
La fase è chiusa quando K1-K8 sono coperti, il check ha una ricevuta valida e l'handoff porta la riga `Dryer:` e l'esito rosso di K5.
