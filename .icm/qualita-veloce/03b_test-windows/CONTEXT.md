# Fase 03b - test-windows

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: sezione «Test Windows (W1-W6)» e, per la ricevuta, la sezione «Dryer obbligatorio (DR1-DR12)» (DR11: questa fase chiude con una v2) in `.icm/qualita-veloce/input/disegno-consolidato.md`. Dipende da 03_confronto, quindi usa il wrapper e il checker nuovi delle fasi 01 e 02. W3 non è qui: appartiene alla fase 02 (criterio 12). W4 non è qui: è un requisito obbligatorio di percorso-leggero 04_banco (vedi «Spostamento di W4»).

## Obiettivo
Correggere i fallimenti della CI Windows della PR 19 (commit 44e6f30: 94 fallimenti con Node 22 e 24, Ubuntu verde) prima del merge su main, senza saltare né indebolire test, nei file di W1 e W2. I difetti di prodotto si correggono nel prodotto con una regressione che fallisce anche su Linux; i problemi di portabilità dei test si correggono nell'attesa o nella configurazione del test. Tutti i 94 fallimenti vanno corretti prima del merge: quelli di W4 li corregge percorso-leggero 04_banco, e la CI si giudica dopo la pubblicazione congiunta delle due fasi.

## Spostamento di W4
- Al commit d848e7b `tests/caronte-bench-runner.test.cjs` ha 20 test rossi su 242 (metà con «patch non applicabile: 0 occorrenze»: le ancore di `tools/caronte-bench/arms/B/overlay.json` non esistono più dopo la fase 03 di percorso-leggero). Il contratto di percorso-leggero 04_banco dichiara quel test rosso dopo la sua fase 03 e verde solo con 04_banco.
- Con W4 qui, la ricevuta di questa fase doveva far passare `tests/caronte-bench-runner.test.cjs`, ma 04_banco parte solo dopo la chiusura di qualita-veloce 04, che dipende da questa fase: blocco circolare.
- W4 tocca solo `tools/caronte-bench/bench.cjs` e `tests/caronte-bench-runner.test.cjs`, già output di 04_banco. Il requisito W4 (scelta tecnica, regressione rossa prima, casi negativi e criterio proprio) è ora nel contratto `.icm/percorso-leggero/04_banco/CONTEXT.md`. Nessun controllo è rimosso: cambia solo la fase che lo esegue.
- Questa fase non modifica `tools/caronte-bench/bench.cjs` né `tests/caronte-bench-runner.test.cjs`. Se servisse toccarli, BLOCCATO.

## Scelte confermate
- W1 `tests/light-path.test.cjs:15`: `GIT_CONFIG_GLOBAL` diventa `process.platform === 'win32' ? 'NUL' : os.devNull`, come in `isolation.cjs:112` e `isolated-delivery.cjs:33`. Solo il test cambia. È un valore di configurazione dipendente dalla piattaforma (ammesso da W6), non un test condizionato.
- W2 `repository-setup.cjs` (`findExclude`, riga 41-43): il confronto usa `fs.realpathSync.native(root)` oltre a `fs.realpathSync.native(top)`, così una root non canonica (percorso 8.3 su Windows, symlink su Linux) non dà più `null`. Il valore restituito (`git rev-parse --path-format=absolute --git-path info/exclude`) non cambia forma; se su Windows risulta il percorso lungo, l'attesa di `tests/repository-setup.test.cjs` si calcola dal percorso canonico (`fs.realpathSync.native`), senza togliere asserzioni.
- W2 regressione: in `tests/repository-setup.test.cjs` un test crea un repository Git in `fs.mkdtempSync`, un link alla sua cartella con `fs.symlinkSync(real, link, 'junction')` (il tipo `junction` vale su Windows senza privilegi ed è ignorato su POSIX) e chiama `planRepository(link, spec)`: `exclude` deve essere il file `info/exclude` del repository, non `null`. Senza la correzione il test fallisce su Linux.
- W5 ciclo CI: la CI Windows si legge dopo la pubblicazione congiunta di questa fase e di percorso-leggero 04_banco. Prima di 04_banco `tests/caronte-bench-runner.test.cjs` resta rosso anche su Ubuntu, quindi una lettura anticipata non giudica W1 e W2. L'orchestratore legge i log e assegna ogni nuovo fallimento per file: `tests/light-path.test.cjs`, `repository-setup.cjs` o `tests/repository-setup.test.cjs` riaprono questa fase; `tools/caronte-bench/bench.cjs` o `tests/caronte-bench-runner.test.cjs` riaprono percorso-leggero 04_banco. Ogni correzione segue la stessa regola (difetto di prodotto: correzione più regressione eseguibile su Linux; portabilità del test: attesa corretta senza indebolirla) e si ripete la procedura di qualità della fase riaperta. Un fallimento che richiede un file fuori dagli output delle due fasi ferma con BLOCCATO: l'architetto estende il manifest.
- W6: nessun `skip`, `todo`, `only`, test disattivato o condizione `process.platform` usata per evitare un'asserzione. La ricevuta è v2 con dryer; crapper e mutator girano su `repository-setup.cjs`.

## File esatti
- `tests/light-path.test.cjs` (modifica W1)
- `repository-setup.cjs` (modifica W2, alla root del repository)
- `tests/repository-setup.test.cjs` (modifica: regressione W2 ed eventuale attesa canonica)
- Output di stato: `.icm/qualita-veloce/03b_test-windows/output/quality.json`, `review.json`, `logs/`, `qualita-veloce-001/handoff.md`

## Criteri di accettazione
1. W1: `grep -n "GIT_CONFIG_GLOBAL: os.devNull" tests/light-path.test.cjs` non trova nulla e il file usa `'NUL'` su win32; `node --test tests/light-path.test.cjs` passa.
2. W2: la regressione con root raggiunta da link passa con la correzione e fallisce senza (il worker lo mostra nell'handoff con l'esito rosso prima della correzione); tutti i test di `tests/repository-setup.test.cjs` passano su Linux.
3. Nessun test rimosso o reso condizionale: `git diff` dei due file di test (`tests/light-path.test.cjs`, `tests/repository-setup.test.cjs`) non contiene nuovi `skip`, `todo`, `only` né `process.platform` diversi dalla scelta W1.
4. La ricevuta v2 della fase passa `quality-receipt.cjs check` con CRAP < 10 e nessun mutante sopravvissuto non motivato su `repository-setup.cjs`, coppie dryer toccate motivate e riga `Dryer:` nell'handoff.
5. `git diff --name-only <BASE_03b>` limitato al codice non elenca `tools/caronte-bench/bench.cjs` né `tests/caronte-bench-runner.test.cjs`.
6. L'handoff ha la voce aperta «CI Windows» con commit, run della CI ed esito, letta dopo la pubblicazione congiunta con percorso-leggero 04_banco; resta aperta finché la CI Windows non è verde.

## Casi negativi obbligatori
- Regressione W2 eseguita sul codice senza correzione: deve fallire (se passa, il test non prova il difetto e la fase si ferma con BLOCCATO).
- `findExclude` con una root che non è il toplevel (sottocartella del repository): resta `null`, la correzione non allarga il caso.
- `findExclude` fuori da un repository Git: resta `null`.

## Regole dei test
Fixture in `fs.mkdtempSync` e copie con `cpSync` e `dereference: true`; i test devono passare con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e root contenente symlink. Variabili d'ambiente modificate si ripristinano in `finally`. Nessuna dipendenza nuova, nessuna lettura di file reali tramite il runner PTC. Il worker esegue solo `node --test tests/light-path.test.cjs tests/repository-setup.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/03b_test-windows --base <BASE_03b>`, dove BASE_03b è il commit registrato all'inizio della fase, dopo la chiusura della fase 03.
2. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/qualita-veloce/03b_test-windows --test-command "node --test tests/light-path.test.cjs tests/repository-setup.test.cjs" repository-setup.cjs tests/light-path.test.cjs tests/repository-setup.test.cjs
   ```
3. Con un mutante sopravvissuto nel codice toccato o un CRAP >= 10 il lavoro torna al worker; i mutanti equivalenti si motivano nell'handoff.
4. Per ogni coppia di `dry.pairs`: `node .claude/routing/quality-receipt.cjs review .icm/qualita-veloce/03b_test-windows --base <BASE_03b> --equivalent <id>:<motivo>`. Una duplicazione non motivabile torna al worker.
5. Handoff con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>`, gli id citati e la voce aperta «CI Windows», poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 03b_test-windows`.
6. Dopo la pubblicazione congiunta con percorso-leggero 04_banco: esito della CI Windows nell'handoff; ogni nuovo fallimento riapre la fase che possiede il file secondo W5. La CI verde è condizione per il merge su main, non per il check.

## Esclusioni
Restano fuori `quality-receipt.cjs` e `ub-quality.cjs` (fasi 01 e 02), `light-path.cjs`, `tools/caronte-bench/bench.cjs` e `tests/caronte-bench-runner.test.cjs` (W4, percorso-leggero 04_banco), gli altri test e i manifest di altri run. Le ricevute di percorso-leggero si rigenerano nella fase 04.

## Limiti
- Le ricevute di altri run che dichiarano `repository-setup.cjs`, `tests/repository-setup.test.cjs` o `tests/light-path.test.cjs` (per esempio bench-kit, headroom-install-merge, ptc-bench, ptc-v3) non si rigenerano in questa catena, nemmeno se diventano non attuali. L'handoff le elenca nella sezione «Limiti e voci da verificare».
- Il check di questa fase non prova la CI Windows verde: i fallimenti W4 si provano corretti solo dopo la pubblicazione congiunta con percorso-leggero 04_banco.

## Handoff (stile Keep a Log)
Sezioni: Aggiunto, Modificato, Corretto, Motivi, Comandi ed esiti (con l'esito rosso prima della correzione W2), Mutanti, Dryer (riga di DR9 e id motivati), Voci aperte (CI Windows, con il rimando a percorso-leggero 04_banco per W4), Limiti e voci da verificare.

## Da verificare (segnalare, non decidere)
- `repository-setup.cjs` e i test toccati compaiono nei manifest di altri run (per esempio bench-kit, headroom-install-merge, ptc-bench, ptc-v3): le loro ricevute possono risultare non attuali.
- La CI Windows resta da leggere dopo la chiusura di percorso-leggero 04_banco; finché quella fase non è chiusa, la voce «CI Windows» resta aperta.

## Criterio di arresto
La fase è chiusa quando i criteri 1-5 sono coperti, il check ha una ricevuta valida e l'handoff porta la riga `Dryer:` e la voce «CI Windows». La voce resta aperta fino alla CI verde dopo la pubblicazione congiunta con percorso-leggero 04_banco.
