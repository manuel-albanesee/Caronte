# Stop dopo due correzioni fallite: decisione (decisione-opus)

## Regola
Una correzione fallita è un piano revisionato che ha cambiato almeno un file di codice (file del piano che non sono test del piano) e in cui un test mirato ha fallito davvero: exitCode intero diverso da 0, nessun `error`, `checks: 'fail'`, `diff: 'present'`. La stessa causa è lo stesso test, cioè runner + file; il selettore non conta. Dopo due correzioni fallite consecutive sullo stesso test, senza un pass dello stesso test in un piano di codice nel mezzo, è negata una delega di scrittura che tocca quel test o i file di codice delle correzioni fallite. Si sblocca con una prova: un piano di soli test, revisionato dopo l'ultima correzione fallita, con test eseguiti davvero, citato in `PREMESSA`. Se anche la correzione sbloccata fallisce serve una prova nuova. Il conteggio riparte quando il test passa in un piano di codice.

La regola si calcola solo da plan.json, review.json e dal mtime di review.json in `<git-dir>/claude-routing-work/<uuid>/`. Nessuno stato nuovo, nessuna configurazione.

## API di `.claude/routing/attempts.cjs`
Costanti: `WINDOW = 40`, `MIN_REASON = 20`, `ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/`.

```js
testKey(runner, file, platform = process.platform)  // runner + '\0' + (win32 ? file.toLowerCase() : file)
codeFiles(plan)               // plan.files privati dei file in plan.tests[].file
realFailure(entry)            // !simulated && outcome==='fail' && !error && Number.isInteger(exitCode) && exitCode!==0
stateDir(root)                // git rev-parse --absolute-git-dir (timeout 20000, windowsHide) + /claude-routing-work; null se Git fallisce
readReviewed(dir)             // per ogni cartella con nome ID e review.json: mtimeMs; ordina per (at, id); ultimi WINDOW; legge plan.json e review.json; scarta in silenzio gli illeggibili -> [{id, at, plan, review}]
chains(history, platform)     // Map key -> {runner, file, count, ids, code:Set, lastAt, lastId}
blocking(map, plan, platform) // catene con count>=2 per cui codeFiles(plan) non è vuoto E (plan.tests contiene la key OPPURE codeFiles(plan) interseca code)
parsePremise(text)            // /^(confermata|falsa|incerta)\s+(\S+)\s+(\S.{19,})$/ -> {verdict, probe, reason} oppure throw
probeError(entry, blocks)     // motivo testuale oppure null
guard(root, plan, premiseText, deps = {})  // deps: dir, platform; throw oppure undefined
```

```text
chains: per ogni h di history (già ordinata per at, id)
  code = h.review.changed ∩ codeFiles(h.plan); se vuoto continua (prova o fase rossa TDD)
  per ogni e di h.review.testEvidence || []: se e.simulated continua
    k = testKey(e.runner, e.file)
    se e.outcome === 'pass': togli k; continua
    se realFailure(e) e checks === 'fail' e diff === 'present': c = catena k o nuova; count++; ids.push(h.id); code aggiunti; lastAt = h.at; lastId = h.id

guard: se !plan ritorna (authorize nega comunque); dir = deps.dir ?? stateDir(root); se !dir ritorna
  history = readReviewed(dir) senza il piano corrente; blocks = blocking(chains(history), plan); se vuoto ritorna
  premiseText undefined -> Blocco; parsePremise; verdetto incerta -> Incerta
  probe = history con id = p.probe o null; motivo = probeError(probe, blocks); se motivo -> Prova
```

Più voci dello stesso test nello stesso piano (selettori diversi) contano una sola correzione: se almeno una fallisce davvero il piano vale un fallimento, altrimenti un pass azzera.

probeError, primo motivo che si applica:
1. probe null: `piano o revisione assenti o illeggibili`
2. codeFiles(probe.plan) non vuoto: `modifica file di codice: una prova contiene solo test`
3. diff diverso da present: `diff vuoto`
4. checks né pass né fail, o testEvidence vuota, o una voce con error o exitCode non intero: `test non eseguiti, obsoleti o con errore di avvio`
5. per una catena bloccante (probe.at, probe.id) <= (lastAt, lastId): `precede l'ultima correzione fallita (<lastId>)`

## Messaggi esatti
- Blocco: `Stop correzioni: il test ${file} (${runner}) è fallito in ${count} correzioni consecutive (${ids.join(', ')}) senza un pass in mezzo. Prima di un'altra correzione esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, senza file di codice, chiuso con delivery review. Poi aggiungi in INPUT PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>. ESCALATION non sblocca questo stop.`
- Sintassi: `PREMESSA non valida: usa PREMESSA: confermata|falsa|incerta <REVIEW_ID della prova> <motivo di almeno 20 caratteri>.`
- Incerta: `PREMESSA incerta: lo stop resta. Riporta all'utente la domanda aperta e la prova ${probe}; per proseguire serve una prova che confermi o smentisca la premessa.`
- Prova: `Prova ${id} non valida: ${motivo}.`

## Aggancio in `.claude/hooks/validate-agent-brief.cjs` (tre righe, nient'altro)
- import accanto agli altri `../routing/`: `const attempts = require('../routing/attempts.cjs');`
- `'PREMESSA'` in coda all'elenco predefinito delle chiavi di `inputMetadata`;
- in `validate`, subito prima di `if (write) authorize(root, constraints.REVIEW_ID, event);`: `if (write) attempts.guard(root, plan, meta.PREMESSA);`

policy.cjs, delivery.cjs, icm.cjs, light-path.cjs, quality-receipt.cjs, autopilot.cjs restano invariati. ESCALATION e la ricevuta ICM fallita continuano a giustificare solo modello ed effort.

## Test `tests/attempts.test.cjs`
Fixture in mkdtempSync con plan.json e review.json scritti dal test e mtime fissati con utimesSync; `deps.dir` iniettato; un solo caso con un vero repository Git temporaneo per `stateDir`.
1. due fail reali, piano con lo stesso test: testo esatto del blocco; 2. un fail: ammesso; 3. fail, pass, fail: ammesso; 4. selettore diverso: negato; 5. test assente ma codice in comune: negato; 6. piano estraneo: ammesso; 7. ETIMEDOUT, «Filtro senza test corrispondenti», exitCode null: non contano; 8. stale, not-run, not-applicable, diff empty, rejected senza testEvidence, simulated: non contano; 9. TDD: due piani di soli test rossi poi codice: ammesso, e un piano di soli test non azzera; 10. fuori ordine: conta l'mtime, a parità l'id; 11. PREMESSA: sintassi errata, motivo di 19 caratteri, incerta, prova inesistente, con codice, con diff vuoto, con error, più vecchia del fallimento: un messaggio esatto ciascuno; prova valida pass e prova valida fail: ammesse; 12. terzo fail dopo lo sblocco: negato con la stessa prova; 13. JSON troncato, plan.json mancante, cartella non UUID, file active.json: ignorati; 14. 41 piani con metà della catena nel più vecchio: ammesso; 15. testKey con win32 e linux; 16. plan null o Git assente: undefined; 17. piano corrente escluso dalla storia; 18. stesso piano con due selettori falliti conta 1.

## Test `tests/attempts-hook.test.cjs`
inputMetadata (esportato) riconosce PREMESSA e ne rifiuta il duplicato; prova di comportamento attraverso `validate` o l'hook, riusando la preparazione dei test di routing esistenti: con due correzioni fallite su disco la delega è negata con il messaggio di blocco e active.json non viene creato; con PREMESSA valida passa.

## Testi
CONSEGNA.md, nuova sottosezione in coda a «Debito e rimedio», prima di `## Consegna isolata (opt-in)`:

```text
### Stop dopo due correzioni fallite

Una correzione fallita è un piano revisionato che cambia almeno un file di codice e in cui un test mirato fallisce davvero (codice di uscita diverso da 0, senza errore di avvio). La causa è il test: runner e file, il selettore non conta. Dopo due correzioni fallite consecutive sullo stesso test, senza un suo pass in un piano di codice in mezzo, è negata la delega di scrittura che tocca quel test o i file di codice di quelle correzioni. Non contano timeout, errori di avvio, processi uccisi, ricevute obsolete o non eseguite, diff vuoto e piani di soli test (prova o fase rossa TDD).

Per proseguire esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, chiuso con `delivery.cjs review` dopo l'ultimo fallimento. Poi scrivi in INPUT `PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>`. Con `incerta` lo stop resta e la domanda va all'utente. Se la correzione sbloccata fallisce ancora serve una nuova prova.

Il conteggio riparte al primo pass del test in un piano di codice e considera gli ultimi 40 piani revisionati; un piano illeggibile è ignorato. ESCALATION non sblocca lo stop e PREMESSA non giustifica un modello superiore. L'autopilota conserva il proprio limite di due check falliti per fase.

```

CLAUDE.md, in coda alla sezione «## Consegna»:

```text
- Dopo due correzioni fallite sullo stesso test, un'altra correzione richiede una prova di soli test e `PREMESSA` in INPUT (CONSEGNA.md, «Stop dopo due correzioni fallite»).
```

CHANGELOG.md, prima sezione:

```text
## Stop dopo due correzioni fallite

- Dopo due correzioni fallite di fila sullo stesso test, Caronte nega la terza delega di scrittura finché una prova di soli test non conferma o smentisce la premessa (`PREMESSA` in INPUT).
- Timeout, errori di avvio, ricevute obsolete e piani di soli test non contano. Il conteggio riparte quando il test passa.
- Il controllo è in `.claude/routing/attempts.cjs`, chiamato da `validate-agent-brief.cjs` prima di aprire la delega. Legge i piani già salvati e non aggiunge stato.
- Limiti: la causa è riconosciuta dal test che fallisce, non dall'ipotesi scritta; il valore della prova resta da valutare nella revisione del diff.

```

previous-files.json: in coda a `sidebarHashes` di `.claude/hooks/validate-agent-brief.cjs` lo sha256 della sua versione alla base del run. Per CONSEGNA.md lo sha256 della versione alla base del run.

## Limiti noti
Un piano di codice che lascia volutamente rosso un test conta come fallimento. Saltare i test evita il contatore, ma resta aperto il controllo dei test e il debito di qualità. L'ordine si basa sul mtime di review.json. È una protezione contro i cicli, non un confine di sicurezza. `stateDir` ripete in piccolo `delivery.locate`, che non è esportato e non si può modificare ora: duplicazione da motivare nel Dryer.
