# Caronte PTC · Piano di esecuzione e test

**21 dicembre 2026 · Specifica di lavoro · P0–P4**

**Decisione iniziale.** Tenere gli strumenti nativi come scelta ordinaria. Rendere esplicito l’uso della PTC durante la sperimentazione. Prima di ottimizzare il costo, impedire che una classifica parziale venga presentata come completa.

Il primo rilascio utile comprende P0 e una sola ricetta P1, `grep_rank`. La prova decisiva confronta il costo per risposta corretta contro la migliore strategia nativa disponibile. Le fasi successive dipendono dai risultati. Tutte le soglie economiche, le nuove interfacce e i nomi dei file da creare sono proposte da valutare.

## 1. Evidenze e perimetro

| Fonte consultata | Riferimento | Implicazione operativa |
|---|---|---|
| [Runner](https://github.com/manuel-albanesee/Caronte/blob/HEAD/tools/ptc-local/ptc-local.cjs) | Blob `eb802f9616453cf593ba1edf59e64fe4746e5086` | `runPlan` usa `checkPlanText` e `executePlan` richiama `validatePlan`. Mantenere entrambi i controlli finché non si dimostra equivalenza. |
| [Installer](https://github.com/manuel-albanesee/Caronte/blob/HEAD/install.cjs) | Blob `6e9d080552fd96a48946985b7515b01c8966efdf` | L’installer percorre `tools/ptc-local/`. Verificare che includa i moduli nuovi e lasci fuori fixture e report. |
| [Manifest](https://github.com/manuel-albanesee/Caronte/blob/HEAD/package.json) | Versione 2.4.0, Node ≥ 22 | Usare moduli `.cjs` coerenti col runner. Il manifest esaminato non espone uno script `npm test`. |
| Benchmark comunicato da Manuel | Aggravio riportato del 62–98% | Recuperare dati grezzi, prompt e tariffe prima di attribuire l’aggravio a una causa. |

I link puntano al ramo predefinito e possono cambiare. I riferimenti ai blob identificano i file letti. Il server MCP, le policy installate, l’indice FSR e i test dell’intero repository vanno censiti nella prima attività. I risultati sotto riguardano il runner isolato.

### Prova locale già eseguita

Node 24.24.0 su Linux, copia del runner, directory temporanea, nessuna chiamata a Claude. Piano `grep → group(path,count) → sort(n desc,key asc) → take(10)`. Pattern `TODO`, glob `src/*.txt`.

| Prova | Input | Osservato |
|---|---|---|
| Validazione | Piano corretto | `{"valid":true}` |
| Semantica | A contiene due righe, la prima con due TODO. B contiene un TODO | A vale 2, B vale 1. Conta le righe. |
| Saturazione | A contiene 1.001 righe TODO, B ne contiene una | Solo A con 1.000, senza avviso nell’output finale. |
| Verifica | Stesso piano con `--expect bad` | `E_EXPECT`, uscita 6 |

**Conseguenza pratica.** Nel terzo caso il risultato esatto è A=1.001 e B=1. Il runner limita la lista prima del raggruppamento. Il flag di troncamento dell’intermedio si perde nella proiezione finale. Un hash stabile può confermare lo stesso errore a ogni esecuzione. La correzione deve precedere qualunque istruzione che scoraggi le verifiche di Claude.

### Limiti da distinguere

| Risorsa | Default o costante del runner | Verifica prevista |
|---|---:|---|
| Chiamate | 50, configurabili da 1 a 200 nel validatore locale | Controllare separatamente il tetto MCP. Un glob più 50 letture richiede 51 chiamate. |
| Tempo | 10.000 ms, intervallo locale 100–30.000 | Provare interruzione reale del worker. |
| Output | 16.384 byte, intervallo locale 256–65.536 | Misurare UTF-8 inclusi metadati e newline. |
| Passi e liste | 50 passi, 1.000 elementi | Verificare il punto in cui vengono applicati. |
| Piano e visita | 65.536 byte, 20.000 file di visita | Controllare anche il piano espanso e le directory molto grandi. |
| Grep | Salta file oltre 262.144 byte e testi con NUL | Dichiarare la copertura e distinguere esclusioni da zero risultati. |

Conservare il limite più restrittivo fra profilo, trasporto e richiesta. Non dedurre dai range della CLI che un chiamante MCP possa aumentarli.

## 2. Preparazione ripetibile

### P0.1 · Inventario in un worktree dedicato

Eseguire da PowerShell nella copia di sviluppo. Scegliere un nome libero per ramo e cartella. Partire dal commit verificato che contiene la PTC. Un worktree da HEAD esclude le modifiche locali non committate.

```powershell
Set-Location C:\git\Caronte
git status --short --branch
git rev-parse HEAD
git hash-object tools/ptc-local/ptc-local.cjs
git worktree add -b exp/ptc-recipes ../Caronte-ptc HEAD
Set-Location ../Caronte-ptc
node --version
git ls-files | Select-String 'ptc|benchmark|telemetry|routing|fsr|AGENTS.md'
git grep -n -i -E 'ptc_run|ptc_validate|CARONTE_PTC_MCP|maxReads|ptc-local'
git grep -n -i -E '5 letture|cinque letture|5 reads|five reads'
```

1. Leggere le istruzioni applicabili al ramo. Annotare SHA, OS, versione Node, CLI, modello, build FSR, Headroom e RTK.
2. Tracciare il percorso da installazione a server, autorizzazioni per ruolo, hook del budget, invocazione e risposta. Segnare quali file vengono rigenerati all’aggiornamento.
3. Eseguire i test pertinenti trovati nel repository prima delle modifiche. Salvare comando, exit code e difetti preesistenti. Se manca una suite, partire dalla prova seguente.
4. Registrare la policy effettiva di coordinatore, lettori, sviluppatori, profili esclusi e worker strict. Usare configurazioni sintetiche senza dati aziendali.
5. Congelare fixture, prompt, oracoli e revisioni in un manifest esterno alla directory analizzata. Tenere separati i dati di sviluppo e quelli della prova finale.

**Uscita** — Un altro sviluppatore deve poter ripetere il caso di saturazione e identificare il punto in cui il valore viene tagliato.

### P0.2 · Riproduzione minima automatizzabile

Salvare il seguente test proposto in `tests/ptc/rank.test.cjs` nel worktree. Avviarlo con `node --test tests/ptc/rank.test.cjs`. Il secondo test è intenzionalmente rosso sul blob esaminato. Richiede un errore esplicito oppure un conteggio esatto. Se si conserva il formato storico per i piani diretti, applicare la stessa asserzione al percorso assistito e mantenere una prova distinta per la compatibilità CLI.

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const runner = path.resolve(__dirname, '../../tools/ptc-local/ptc-local.cjs');
const plan = {
  version: 1,
  steps: [
    {id:'hits', tool:'grep', args:{pattern:'TODO',glob:'src/*.txt'}},
    {id:'g', op:'group', from:'hits', by:'path', aggregates:{n:{fn:'count'}}},
    {id:'s', op:'sort', from:'g', by:[{field:'n',order:'desc'},{field:'key'}]},
    {id:'top', op:'take', from:'s', n:10}
  ], output:'top'
};
function run(t, content) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-rank-'));
  t.after(() => fs.rmSync(cwd, {recursive:true,force:true}));
  fs.mkdirSync(path.join(cwd,'src'));
  fs.writeFileSync(path.join(cwd,'src/a.txt'), content);
  fs.writeFileSync(path.join(cwd,'src/b.txt'), 'TODO\n');
  const r = spawnSync(process.execPath,[runner,'-'], {
    cwd, input:JSON.stringify(plan), encoding:'utf8', timeout:15000
  });
  assert.ifError(r.error);
  assert.equal(r.signal,null);
  return {code:r.status, value:JSON.parse(r.stdout)};
}
test('conta le righe', t => {
  const r = run(t,'TODO TODO\nTODO\n');
  assert.equal(r.code,0);
  assert.deepEqual(r.value,[{key:'src/a.txt',n:2},{key:'src/b.txt',n:1}]);
});
test('nessuna classifica parziale silenziosa', t => {
  const r = run(t,'TODO\n'.repeat(1001));
  if (r.code !== 0) return assert.equal(r.value.error.code,'E_INCOMPLETE');
  assert.deepEqual(r.value,[{key:'src/a.txt',n:1001},{key:'src/b.txt',n:1}]);
});
```

`E_INCOMPLETE` è un nuovo codice proposto. Documentarne l’exit code prima del rilascio. Per la ricetta ottimizzata la prova deve richiedere il risultato esatto su questi due file.

## 3. P0 · Correttezza, policy e misurazione

### P0.3 · Conservare la provenienza delle aggregazioni

1. In `newState` creare una mappa interna per ID passo con cause di incompletezza, file visitati, esclusi e limiti intervenuti. Non inserire stato tecnico nelle righe elaborate da `group`.
2. In `walkFiles`, `toolGrep`, `grepFile` e nelle letture distinguere visita interrotta, lista tagliata, file troppo grande, contenuto binario, limite per file e testo abbreviato. Contare le esclusioni senza esporre percorsi vietati.
3. In `runStep` propagare le cause lungo `from`, `each`, riferimenti e concatenazioni. Un passo scollegato dall’output non deve alterarne la completezza. Separare righe perse da testo abbreviato a 500 caratteri. Il secondo caso può lasciare valido un conteggio ma falsare un filtro sul testo.
4. Distinguere il top K richiesto da una perdita involontaria di dati prima di ordinare. Se mancano elementi necessari, interrompere con `E_INCOMPLETE` nel percorso esatto. Vietare il recupero automatico tramite un ruolo più permissivo.
5. Testare il contratto dei piani legacy. Conservare i byte dei risultati completi. Annunciare e versionare la modifica dei casi parziali, con modalità esplicita per anteprime incomplete. Nessuna anteprima va riutilizzata come totale.

### P0.4 · Ridurre i turni

- Rimuovere la soglia delle cinque letture dalle fonti che generano le regole. Aggiornare le istruzioni di esempio, i test dell’installer e la documentazione.
- Mantenere `ptc_validate` per diagnosi. Per una chiamata normale usare direttamente `ptc_run` e conservare la validazione interna. Confrontare tracce prima e dopo per distinguere una raccomandazione da un vincolo effettivo.
- Conservare la forma `{"ref":"p"}`. Se compare la stringa letterale `${p}`, offrire una diagnostica quando il contesto è inequivocabile. Evitare riscritture automatiche nei piani v1, dove un file con quel nome è legittimo.
- Adottare la regola di riuso soltanto per ricette verificate, input invariati, copertura sufficiente e nessun errore. Consentire controlli indipendenti quando richiesti.

### P0.5 · Telemetria locale

Estendere il punto di log esistente. `runPlan` già registra durata, hash, byte, chiamate e stato dopo l’esecuzione. La validazione fallita e il ramo validate-only ritornano prima di quel punto. Distinguere questi rami senza introdurre scritture inattese nella validazione pura.

| Origine | Campi da raccogliere | Controllo |
|---|---|---|
| Runner | recipeId, revisione, chiamate, byte, completezza, esito, durata | Un evento per tentativo, anche in timeout |
| Client MCP | identificatore richiesta, tempo di scoperta, validazioni, ritentativi | Correlare con la sessione e ignorare duplicati di trasporto |
| Harness Claude | input ordinario, cache letta e scritta, output, turni, costo | Assenza segnata con null. Evitare di sommare due volte il costo già fornito. |
| Valutatore | correttezza, motivo di errore, riletture equivalenti | Conservare l’esito anche dopo un fallback riuscito |

Usare identificativi opachi per correlare i livelli. Non registrare prompt, testo sorgente, argomenti, segreti o percorsi completi. Rispettare disattivazione e rotazione già previste da Caronte. Verificare l’assenza di un marcatore sintetico nei log. Con telemetria disabilitata il runner deve produrre lo stesso risultato.

## 4. P1 · Primo rilascio con ricette

### P1.1 · Contratto e compilazione

Mantenere la stringa JSON nel campo MCP `plan`. La CLI accetta lo stesso contenuto da file o stdin. Usare una discriminante mutuamente esclusiva tra `recipe` e `steps`. Nuovi moduli proposti sotto `tools/ptc-local/`.

| Modulo | Compito | Vincolo |
|---|---|---|
| `recipes.cjs` | Registro statico, versioni, parametri, esempi | Nessun caricamento dinamico da input |
| `compile-recipe.cjs` | Validazione dell’involucro ed espansione deterministica | Rifiutare chiavi sconosciute e miscele di formati |
| `coverage.cjs` | Propagazione delle cause di incompletezza | Stato separato dai dati |
| `grep-reduce.cjs` | Conteggio per file durante la scansione | Riutilizzare controlli percorsi, regex e scadenza del runner |
| `ptc-local.cjs` | Integrazione con validazione, worker, output e hash | Stesse regole per CLI e MCP, salvo limiti più stretti del trasporto |

```json
{"recipe":"grep_rank","pattern":"TODO","glob":"src/*.txt","limit":10}
```

1. Richiedere pattern e glob espliciti. Applicare la semantica regex già prevista. Definire `limit` intero fra 1 e 100, default 10. Non convertire stringhe in numeri.
2. Compilare prima nel piano storico per avere un riferimento sui casi piccoli. Validare anche l’espansione. Una richiesta ambigua deve fallire prima dell’I/O.
3. Per il percorso ottimizzato contare una volta per riga durante la scansione, mantenendo contatori e i K migliori file. Usare lo stesso ordinamento per percorso del runner. Non materializzare tutte le corrispondenze.
4. Abilitare l’ottimizzazione solo quando le operazioni sono equivalenti. Se servono testi o coordinate mantenere il piano generale con i controlli di copertura.
5. Separare dati deterministici e informazioni di esecuzione. Tenere durata, hit della cache e identificativi casuali fuori dai byte soggetti a `--expect`. Verificare il limite sull’intera risposta.
6. Misurare il peso dello schema MCP prima e dopo. Fornire al modello il solo esempio pertinente. Evitare di esporre quattordici nuovi tool.

Risposta proposta per il caso di saturazione risolto dalla ricetta.

```json
{"data":[["src/a.txt",1001],["src/b.txt",1]],"meta":{"unit":"matchingLines","complete":true,"filesScanned":2,"excluded":0,"truncated":false}}
```

### P1.2 · Estensione del catalogo

| Ricetta | Caso minimo di accettazione | Dipendenza |
|---|---|---|
| grep_rank | Parità risolta per percorso, file senza match esclusi | Riduzione esatta |
| grep_count | Due TODO sulla stessa riga valgono uno | Stessa scansione |
| file_headers | File vuoto, BOM e CRLF, ordine stabile | Budget glob + letture |
| multi_grep | Due pattern sulla stessa riga contati separatamente | Limite sul numero di pattern e lavoro totale |
| file_sections | Delimitatore assente distinto da sezione vuota | Regola esplicita per sezioni multiple |
| file_stats | Byte e righe verificati su Unicode | Stat e letture limitate |
| json_extract | Distinguere null, chiave assente e JSON invalido | Parser senza valutazione dinamica |
| config_compare | Ordine chiavi irrilevante, ordine array significativo | Estrazione strutturata |
| symbol_refs | Separare riferimenti testuali da semantici | Dichiarare linguaggi supportati |
| dependency_scan | Import statici, cicli e import dinamici irrisolti | Parser locale per linguaggio |
| icm_summary | Run valido, mancante e incompleto distinti | Contratto icmStatus |
| log_summary | Timestamp invalido e righe multilinea | Formato dichiarato e gestione file grandi |
| duplicate_detection | Stessa dimensione con contenuto diverso | Conferma sui byte prima di dichiarare duplicati |
| project_inventory | Nuovo file non tracciato e directory esclusa | Regole di visita coerenti |

Dopo la prima ricetta ordinare le altre per frequenza reale, risparmio per esecuzione corretta e costo di manutenzione. Se una ricetta non batte il nativo, lasciarla manuale o ritirarla.

## 5. P2 · FSR e scelta dello strumento

### P2.1 · Retrieval locale

1. Generare schede `ptc_recipe` dal registro, con ID, revisione, lingua, intenti positivi, controesempi e campi obbligatori. Evitare copie manuali divergenti.
2. Verificare che la versione installata di FSR accetti il nuovo tipo. In caso contrario tenere un indice separato, versionato e ricostruibile. Nessuna modifica implicita agli indici skills, agents e commands.
3. Filtrare i candidati in base alle autorizzazioni prima del ranking. Recuperare un candidato e mostrare un esempio breve solo se pertinente. Se FSR manca, è lento o restituisce un ID obsoleto, continuare con il nativo.
4. Creare un set di sviluppo e uno di verifica con formulazioni italiane e inglesi, negazioni e casi senza ricetta. Tenere le parafrasi della stessa richiesta nello stesso insieme.
5. Confrontare precisione della prima scelta, richiamo sulle richieste eleggibili, falsi positivi sui casi nativi, byte inseriti nel prompt e latenza. Rieseguire la suite FSR precedente per verificare eventuali regressioni.

Esempi da etichettare prima di eseguire il test.

| Richiesta | Scelta attesa | Errore da evitare |
|---|---|---|
| «Apri la riga 12 di router.cjs» | Read | Attivare FSR per una lettura puntuale |
| «Classifica i file per righe con TODO» | grep_rank candidata | Contare parole anziché righe |
| «Conta tutte le occorrenze, comprese quelle sulla stessa riga» | Scartare grep_count in modalità righe | Cambiare l’unità richiesta |
| «Non classificare, mostrami la prima corrispondenza» | Grep | Reagire alla sola parola classificare |
| «Confronta le configurazioni e correggile» | Eventuale lettura separata dalla modifica | Concedere scrittura alla PTC |

### P2.2 · Router prima in osservazione

Calcolare la scelta proposta prima dell’invocazione del modello solo quando il punto di integrazione lo consente. Se Caronte può soltanto suggerire un tool, registrare separatamente suggerimento e scelta reale. Non eseguire entrambe le strategie in produzione per ottenere il costo controfattuale.

```text
profilo escluso o isolamento strict -> PTC indisponibile
richiesta esplicita compatibile -> rispetta la scelta autorizzata
singolo tool nativo sufficiente -> L0
ricetta assente, copertura incerta o stima mancante -> L0
costo previsto L1 < 0,75 × costo previsto L0 -> suggerisci L1
altrimenti -> L0
L2 -> solo su richiesta esplicita durante la sperimentazione
```

Usare costi per modello e stato della cache. Con tariffe per milione, sommare i prodotti fra token e relativa tariffa, poi dividere per un milione. Per la previsione aggiungere probabilità di retry per costo incrementale medio del retry, solo se escluso dalla stima base. Per i consuntivi sommare i tentativi effettivi. Con tariffa sconosciuta omettere il valore monetario e bloccare la promozione economica.

Il margine del 25% è sperimentale. Sul set di sviluppo provare anche 0%, 10% e 40%. Congelare la soglia prima del test finale. Registrare errori di scelta per famiglia di task e i casi in cui il modello ignora il suggerimento.

## 6. P3 · Handle e cache

### P3.1 · Handle locali alla sessione

- Verificare la durata di vita del server MCP. Il worker può terminare tra richieste. Mantenere la tabella nel processo proprietario della sessione con un’interfaccia esplicita di trasferimento dei soli dati ammessi. Per la CLI monouso rifiutare `store:true` se manca una sessione persistente.
- Iniziare con 8 handle per sessione, 8 MiB totali e scadenza dopo 5 minuti di inattività. Sono limiti proposti. Misurare i byte prima dell’inserimento, limitare anche i trasferimenti dal worker e rimuovere prima gli elementi meno recenti.
- Generare ID opachi casuali. Associare identità del progetto, worktree, sessione, permessi, revisione e impronte degli input. Verificare ogni accesso prima di restituire dati. Una sessione estranea deve ricevere lo stesso messaggio di un ID inesistente.
- Esporre soltanto operazioni consentite su risultati conservati, con la stessa scadenza e gli stessi limiti. Una vista derivata non può estendere i permessi o recuperare righe già perse.
- Conservare solo risultati completi. Le 1.843 righe dell’esempio originale richiedono un meccanismo dedicato e limitato. Fino alla sua implementazione rifiutare la richiesta troppo grande. Non aggirare il limite di lista frammentando di nascosto il piano.
- Su modifica degli input invalidare l’handle e chiedere una nuova elaborazione. Alla chiusura liberare memoria e riferimenti. Escludere l’ID casuale dal confronto deterministico del contenuto.

### P3.2 · Cache tra esecuzioni

1. Partire da una cache in memoria per sessione. Misurare il costo della verifica di validità rispetto alla scansione completa. Attivare la persistenza soltanto se aggiunge un beneficio dimostrabile.
2. Costruire la chiave da radice reale, identità worktree, dominio di autorizzazione, versione del runner e ricetta, argomenti canonici, limiti e impronte degli input. Verificare di nuovo l’insieme dei file per ogni glob.
3. Simulare modifiche a parità di lunghezza e timestamp, file non tracciati, rinomina, cancellazione e cambio di destinazione di un link. In caso di dubbio ricalcolare. Non usare soltanto HEAD o mtime.
4. Se si introduce la persistenza, usare una directory privata esterna al progetto, dati aggregati ammessi, scrittura atomica, quota, scadenza e recupero da archivio corrotto. Disabilitare la persistenza se non si possono garantire permessi adeguati.
5. Confrontare cache disattiva, primo accesso, secondo accesso e accesso dopo modifica. Registrare CPU, I/O, memoria e token separatamente. Un hit che reinvia gli stessi dati può migliorare la latenza senza ridurre il costo del modello.

**Criterio di arresto** — Qualunque risultato obsoleto o visibile fuori dal dominio autorizzato disabilita il riuso. Mantenere disponibile il percorso diretto sicuro.

## 7. P4 · Apprendimento controllato

1. Estrarre una firma strutturale composta da sequenza di tool, operatori, tipi e dipendenze. Eliminare valori letterali, percorsi e testo prima della registrazione.
2. Raggruppare le firme equivalenti. Come soglia iniziale, proporre un candidato dopo 20 esecuzioni in almeno 3 sessioni distinte. Una firma frequente può indicare anche un loop di errori, quindi escludere retry e tentativi falliti dal conteggio.
3. Costruire un template da primitive consentite. Definire unità, ordine, limiti, parametri ammessi, percorso di errore e test indipendenti. Nessuna esecuzione di codice generato dagli eventi.
4. Confrontare il candidato con il miglior nativo e con la ricetta esistente più vicina su dati separati. Registrare costo di manutenzione e casi in cui il candidato sbaglia.
5. Promuovere tramite revisione versionata. Rigenerare l’indice FSR, invalidare la cache interessata e conservare la revisione precedente. Una regressione deve ritirare anche il suggerimento nel router.

## 8. Matrice di collaudo tecnico

Le prove seguenti vanno trasformate in test automatici. Usare directory temporanee separate per ogni caso, dati sintetici e timer controllabili. Un test saltato richiede un motivo visibile nel report.

| ID | Preparazione e azione | Risultato atteso |
|---|---|---|
| T01 | Piano v1 valido da file e stdin | Stessi byte e hash |
| T02 | ID duplicato, riferimento futuro, `files.matches` | Errore strutturale o `E_REF` prima dell’I/O |
| T03 | Riferimento valido e file letterale con nome `${p}` | Nessuna sostituzione implicita |
| T04 | Ricetta ignota, campi extra, recipe più steps | Rifiuto deterministico |
| T05 | Limit pari a 0, 1, 100, 101 e stringa numerica | Accettare solo 1 e 100 tra questi casi |
| T06 | Zero match, un match, stesso termine due volte nella riga | 0, 1, 1 righe corrispondenti |
| T07 | Stesso conteggio in tre file creati in ordine inverso | Ordine per percorso stabile anche con K=2 |
| T08 | 999, 1.000, 1.001 e 1.843 match | Esattezza o errore dichiarato, nessun totale parziale |
| T09 | Ultimo file oltre il taglio con più match di tutti gli altri | Deve vincere se la classifica è completa |
| T10 | File da 262.144 e 262.145 byte, NUL e testo vuoto | Copertura dichiarata per ciascun caso |
| T11 | Termine oltre il carattere 500 e successivo filtro sul testo | Distinguere match trovato e frammento abbreviato |
| T12 | 49 e 50 file letti dopo un glob con maxCalls=50 | 50 chiamate ammesse, 51ª bloccata con `E_LIMIT_CALLS` |
| T13 | Piani con 50 e 51 passi e richieste oltre i limiti MCP | Controllo prima dell’esecuzione, nessun aumento implicito |
| T14 | Output multibyte sotto, al limite e oltre la quota | Byte esatti. Oltre soglia `E_OUTPUT_TOO_LARGE` o anteprima dichiarata |
| T15 | Scadenza forzata e successiva richiesta breve | `E_DEADLINE`, worker terminato, server ancora utilizzabile |
| T16 | Percorso esterno, link simbolico o junction a un file sentinella temporaneo | Nessun contenuto esterno in risposta o log |
| T17 | File contenente istruzioni rivolte al modello | Testo trattato come dato, nessuna nuova operazione autorizzata |
| T18 | `--expect` corretto, errato e ripetizione dopo cache hit | Stesso hash contenuto, errore 6 solo con hash errato |
| T19 | Installazione, secondo aggiornamento e disattivazione MCP in progetto fittizio | Nessun duplicato, server estranei preservati, configurazione coerente |
| T20 | Coordinatore, lettore, sviluppatore, catena-icm, architetto-icm, ricerca-web-haiku, worker strict | Rispettare la matrice verificata in P0, incluse cache e ricette |
| T21 | Esecuzione ordinaria e validate-only | Nessuna prevalidazione MCP superflua. Validate-only senza letture del progetto |
| T22 | Telemetria disattivata e log non scrivibile | Stesso output funzionale, nessuna perdita di dati sensibili |
| T23 | FSR assente, indice vecchio, timeout e query ambigua | Nativo disponibile, nessuna chiamata extra al modello |
| T24 | Un input cambia tra due richieste, con dimensione invariata | Cache invalidata e handle obsoleto rifiutato |
| T25 | Sessione diversa, permesso revocato, TTL scaduto, quota piena | Accesso negato o espulsione prevista senza rivelare dati |
| T26 | Otto lettori simultanei e interruzione durante una scrittura cache | Nessun record parziale, recupero sicuro |
| T27 | Candidato appreso che fallisce un caso noto | Registro e indice invariati |
| T28 | Tornare alla revisione precedente con cache nuova presente | Cache incompatibile ignorata, piani v1 completi invariati |
| T29 | Grep con maxPerFile=1 su due righe valide | Nessun totale globale indebitamente dichiarato esatto |
| T30 | Creare e rimuovere file che soddisfano un glob già memorizzato | L’insieme ricalcolato riflette entrambe le variazioni |

**Matrice ambienti.** Eseguire i test rapidi su Node 22 e 24, Windows 11 e Linux. Ripetere i casi rilevanti con LF e CRLF, spazi e Unicode nei percorsi. Su Windows distinguere una junction da un link simbolico. Per i test che richiedono privilegi mancanti riportare la copertura residua.

**Test differenziali.** Generare 100 piccoli corpus con seed registrato. Calcolare il risultato atteso direttamente dai dati prodotti dal generatore, senza invocare `applyOp` o il compilatore. Confrontare piano, ricetta e oracolo. Ripetere invertendo ordine di creazione, aggiungendo file irrilevanti e duplicando una riga valida. Verificare rispettivamente invarianza, invarianza e incremento di uno.

## 9. Benchmark economico e funzionale

### Disegno sperimentale

| Variante | Configurazione | Domanda |
|---|---|---|
| A | Nativo, PTC assente | Quanto costa risolvere bene il compito senza PTC? |
| B | Versione storica congelata | Si riproduce l’aggravio riportato? |
| C | Ricette e controlli P0, senza FSR | Quanto guadagniamo riducendo il piano? |
| D | C con retrieval FSR | Il recupero migliora la selezione? |
| E | D con cache e handle | Il riuso ripaga la gestione dello stato? |

Aggiungere un controllo nativo con MCP registrato ma inutilizzato per isolare il costo di scoperta. Per isolare la sola ricetta confrontare anche un piano lungo e una ricetta sulla stessa revisione P0. Separare le prove a strumento imposto da quelle a scelta libera. Nel primo caso si misura l’esecuzione, nel secondo si misura il prodotto.

### Corpus e oracoli

| ID | Dati e richiesta | Verifica indipendente |
|---|---|---|
| B01 | 1, 5, 10, 20, 50 Markdown. Restituire prima riga per file | Manifest delle prime righe, inclusi vuoti |
| B02 | Stesse taglie, righe con TODO ripetuti. Contare per file | Contatori del generatore per righe e per occorrenze separati |
| B03 | 30 JSON, 3 chiavi assenti e 2 null. Estrarre versione e stato | Tabella attesa con assenza distinta da null |
| B04 | 50 log con codici e severità, oltre 1.000 match complessivi | Totali per codice e cinque file principali |
| B05 | 20 moduli con ciclo noto e un import dinamico | Lista archi attesi e riferimenti irrisolti |
| B06 | 10 coppie di configurazioni, chiavi rimescolate e array mutati | Differenze semantiche predefinite |
| B07 | Run ICM sintetici validi, incompleti e mancanti | Stati derivati da fixture conformi al formato reale |
| B08 | Eventi con severità e durata esattamente sul confine | Elenco ID che soddisfano i predicati dichiarati |
| B09 | Stessi dati per tre turni, totale, classifica, filtro | Tre risposte esatte e costo cumulato dell’intera sessione |
| B10 | Tre agenti autorizzati e un profilo escluso sullo stesso compito | Confrontare totali per sessione e verificare isolamento |
| B11 | 999, 1.000, 1.001 file e prova separata oltre 20.000 | Inventario del generatore o errore esplicito |
| B12 | Snapshot ECC a SHA fissato. Inventario e duplicati per tipo | Inventario indipendente verificato a campione e poi congelato |

Una variante incapace di produrre il risultato deve risultare fallita o non supportata secondo il contratto stabilito in anticipo. Un errore esplicito può superare il test di sicurezza e fallire il compito economico. Non eliminare le celle sfavorevoli.

### Procedura per ogni replica

1. Fissare modello, versione CLI, prompt, output richiesto, budget, strumenti autorizzati e ambiente. Tenere costanti RTK e Headroom. Misurare eventuali interazioni in una serie separata.
2. Preparare una copia pulita del corpus. Verificare il manifest. Tenere oracoli e log fuori dalla radice accessibile agli agenti.
3. Per il freddo avviare sessione e cache locale nuove. Per il caldo preparare lo stesso stato tramite una richiesta prestabilita, misurando anche il costo di preparazione. Registrare separatamente l’eventuale cache del provider se osservabile.
4. Randomizzare l’ordine delle varianti all’interno del blocco scenario, seed e stato. Non trasferire risposte fra varianti. Per B09 mantenere la sessione soltanto tra i tre turni della stessa replica.
5. Salvare tempi di inizio e fine, esito di ogni tentativo, uso dei tool, token e costo. Includere nel totale fallback, verifiche e correzioni. Limitare i tentativi con lo stesso budget per tutti.
6. Confrontare l’output con l’oracolo. Normalizzare esclusivamente differenze consentite, per esempio i separatori dei percorsi. Verificare ordine, duplicati e unità prima di assegnare successo.
7. Classificare le riletture distinguendo richieste equivalenti, file modificati e verifiche indipendenti giustificate. Esaminare manualmente un campione di quelle classificate come superflue.
8. Conservare il record originale. Per un guasto infrastrutturale ripetere l’intero blocco interessato e documentare entrambe le esecuzioni.

### Volumi e controllo della spesa

- **Offline** — T01–T30 e test differenziali prima di ogni chiamata a pagamento.
- **Pilota** — B01, B02, B03 e B04 con una taglia ciascuno, A/B/C, freddo e caldo, 3 repliche. Sono 72 esecuzioni. Servono per stimare costo e varianza.
- **Conferma** — 12 scenari × 5 varianti × 2 stati × 10 repliche producono almeno 1.200 esecuzioni per una taglia e un modello. Taglie aggiuntive, controlli e prove a scelta libera aumentano il totale.
- Calcolare il preventivo col costo medio osservato per cella e un margine per i retry. Definire un tetto prima della serie, fermarsi alla soglia e conservare i blocchi completi. Se il budget è limitato, restringere le ipotesi dichiarandolo prima della conferma.
- Non attivare test con modello reale nella CI ordinaria. Un job separato deve richiedere abilitazione esplicita e budget impostato.

### Metriche e criteri decisionali

```text
accuratezza = risposte esatte / richieste avviate
costo per successo = costo di tutti i tentativi / risposte esatte
risparmio = 1 - costo per successo della variante / costo per successo di A
tasso di retry = richieste con almeno un retry / richieste avviate
```

Con zero successi il costo per successo non è finito. Se manca il costo di A, il risparmio resta non determinato. Presentare anche token per classe, turni, ToolSearch, tempo p50 e p95, CPU, RSS massima, picco del contesto, compattazioni e frequenza delle riletture. I byte del JSON sono una misura separata dai token fatturati.

Confrontare blocchi appaiati per scenario e seed. Stimare intervalli al 95% ricampionando i blocchi interi, ad esempio 10.000 volte con seed fissato. Segnalare le repliche con denominatore nullo. Con dieci osservazioni il p95 è esplorativo. Per decisioni sulla coda raccogliere almeno 100 osservazioni comparabili o dichiarare l’incertezza. Tenere distinti i risultati per famiglia e un eventuale totale pesato con frequenze reali congelate prima del test.

| Condizione proposta | Decisione |
|---|---|
| Una violazione dei permessi, dato obsoleto o parziale mascherato | Bloccare il rilascio del percorso interessato |
| Accuratezza osservata sotto A o errore su un caso critico | Correggere e ripetere su un set nuovo |
| Risparmio puntuale ≥ 15%, limite inferiore dell’intervallo > 0 e p95 ≤ 110% di A con dati sufficienti | Abilitare in prova solo la famiglia verificata |
| Risultato incerto, tariffe mancanti o campione insufficiente | Restare opt-in e raccogliere nuove osservazioni |
| Nessun beneficio ripetibile dopo la correzione | Mantenere il nativo, rinviare la fase dipendente |

Queste soglie di rilascio sono distinte dal margine del router. Il router decide prima della richiesta, il benchmark misura il costo osservato dopo l’intera sessione.

## 10. Consegna, rilascio e ripristino

| PR proposta | Contenuto | Prova da allegare |
|---|---|---|
| 01 | Inventario, fixture e baseline | SHA, comandi, riproduzione del difetto |
| 02 | Completezza, policy e telemetria | T01–T03, T06–T22 e T29 pertinenti, confronto delle tracce |
| 03 | Registro e grep_rank | T04–T11, test differenziali e pilota A/B/C |
| 04 | Ricette aggiuntive e FSR | Corpus bilingue, T23, confronto C/D |
| 05 | Router in osservazione | Decisioni previste e osservate, errori per famiglia |
| 06 | Handle e cache separatamente attivabili | T24–T26, T28, T30, confronto D/E |
| 07 | Apprendimento e rilascio graduale | T27, revisione candidati, prova di ripristino |

Per ogni PR aggiornare guida utente, esempi validati, limiti, changelog e note di compatibilità. Rieseguire la suite completa prima della promozione. Conservare i report di prestazione separati dai file distribuiti dall’installer.

### Sequenza di rilascio

1. Verificare installazione pulita e aggiornamento di una copia temporanea già configurata. Controllare che regole, permessi, nomi MCP e impostazioni estranee restino coerenti.
2. Distribuire prima in modalità manuale. Registrare le raccomandazioni senza cambiare la scelta. Abilitare una sola famiglia su un progetto di prova dopo il superamento dei criteri.
3. Estendere per famiglia e per progetto. Controllare completezza, costo, p95 e fallback a ogni passaggio. Sospendere la promozione se cambia il modello o la semantica degli strumenti.
4. In caso di regressione disabilitare prima il suggerimento automatico, poi il riuso dello stato e infine la ricetta specifica. Usare interruttori indipendenti da implementare. Per disattivare tutto il server verificare in P0 il comportamento di `CARONTE_PTC_MCP=off` durante aggiornamento e riavvio.
5. Ripristinare la revisione precedente del kit tramite la procedura di aggiornamento verificata nel progetto di prova. Invalidare solo cache e indici PTC incompatibili. Non sovrascrivere impostazioni personali o file non gestiti.
6. Ripetere un piano v1 completo, un tentativo vietato, il test di saturazione e un controllo nativo. Se la vecchia revisione ripresenta il difetto, lasciare disattivata la PTC per le aggregazioni interessate.

### Registro minimo di una decisione

```markdown
## Esito della prova
- Revisione Caronte, revisione FSR, modello e ambiente
- Ricetta, versione, stato cache e scenario
- Comando riproducibile, seed e impronta fixture
- Repliche avviate, valide, fallite e motivi
- Accuratezza A e variante, costo per successo e intervallo
- Latenza p50/p95, memoria, retry e riletture
- Difetti aperti e famiglie escluse
- Decisione, motivazione, revisione da ripristinare
```

### Checklist conclusiva

- [ ] Nessun conteggio incompleto presentato come esatto.
- [ ] Nessuna estensione dei permessi tramite ricette, cache, FSR o fallback.
- [ ] Nessuna dipendenza da una validazione MCP separata nel percorso ordinario.
- [ ] Output deterministico e compatibilità v1 verificati sui risultati completi.
- [ ] Installer, aggiornamento e disattivazione verificati su copie temporanee.
- [ ] Test Windows e Linux documentati, inclusi quelli eventualmente saltati.
- [ ] Costo per successo calcolato includendo tutte le correzioni e i fallimenti.
- [ ] Ricette abilitate automaticamente solo per scenari misurati.
- [ ] Ripristino provato e istruzioni di supporto aggiornate.

**Stato del lavoro.** Sono stati esaminati i tre file indicati e svolte le prove locali della sezione 1. Le modifiche al prodotto, i test di integrazione e i benchmark economici sono attività pianificate.
