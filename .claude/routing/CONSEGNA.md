# Deleghe con modifica, test e revisione Git

L’orchestratore sceglie lo specialista più adatto e scrive il brief. Ogni delega scrivibile nella root Git include un piano. Usa un solo worker scrivibile alla volta nel worktree. Per ricerche e revisioni in sola lettura basta il brief. Se occorre un secondo punto di vista, il reviewer riceve da leggere il diff Git e un quesito circoscritto. L’orchestratore controlla sempre il delta e l’esito direttamente.

## Prima di avviare il worker

Elenca con percorsi Git esatti i soli file che il worker può modificare o creare, inclusi i test. Scegli le verifiche applicative che coprono il comportamento cambiato o una regressione direttamente impattata. Verifica che il selettore e la configurazione del runner indirizzino solo le verifiche previste. Assegna un motivo concreto a ogni test e indica in `inputs` configurazioni o altre dipendenze del test da includere nell’impronta della ricevuta.

Esempio TypeScript con un test Vitest mirato:

```json
{
  "profile": "ecc-tdd-guide",
  "files": ["src/parser.ts", "tests/parser.test.ts"],
  "inputs": ["package.json", "vitest.config.ts"],
  "tests": [
    {
      "runner": "vitest",
      "file": "tests/parser.test.ts",
      "because": "Verifica la conversione del nuovo formato accettato dal parser"
    }
  ]
}
```

Passa il JSON da file temporaneo o da stdin. Esegui dalla root del worktree:

```text
node .claude/routing/delivery.cjs plan <file.json>
node .claude/routing/delivery.cjs plan -
```

Il comando salva la baseline del contenuto corrente dei soli file dichiarati, anche se già modificati o nuovi. Un indice Git temporaneo mantiene intatto lo staging dell’utente. Il risultato include un ID e il comando di verifica. In VINCOLI inserisci `CAPABILITY: write`, `REVIEW_ID: <id>` e i percorsi. In VERIFICA includi il comando restituito dal piano e cosa dimostra. L’hook controlla che il piano corrisponda al profilo e che i file siano ancora alla baseline quando autorizza Agent. Se il task ha criteri espliciti, aggiungili al JSON di piano come `criteria: [{"id":"c1","description":"..."}]`; chiedi al worker di restituire per ciascuno esito (`soddisfatto`, `non soddisfatto` o `non verificato`), prova osservabile e vincolo aperto. Il coordinatore registra il resoconto worker prima della review con `node .claude/routing/delivery.cjs handoff <id> <file.json>`. La review espone i criteri uno per uno; un criterio senza prova o con stato non soddisfatto impedisce l’accettazione.

## Criteri legati ai test

Un criterio può nominare i suoi test: `{id, description, tests:["tests/x.test.cjs#nome"], expect:"red-green"|"green-green"|"green"}`. I test devono essere già nel piano. In alternativa: `{id, description, untestable:"motivo"}`. Senza `tests` né `untestable` il criterio resta come prima.

- `red-green`: comportamento nuovo o difetto. Il test deve fallire alla baseline e passare dopo.
- `green-green`: refactoring. Il test passa prima e dopo.
- `green`: per i runner senza prova rossa (dotnet, maven, gradle). Conta solo il verde.

Quando i test sono verdi, `check` li esegue una volta su una copia temporanea del progetto: file del piano com'erano all'inizio, test attuali. Il risultato sta in `red.json` e vale finché i test non cambiano. Rosso valido: asserzione fallita, oppure errore di caricamento che nomina un file del piano. Limite totale 600 s (`CARONTE_RED_BUDGET_MS`).

Lo stato dei criteri legati lo calcola Caronte. Il resoconto del worker resta come `workerClaim` e non conta. `review` dà `blocked` se un criterio non è soddisfatto (per esempio «test già verde alla baseline») e `proven-pending-coordinator-review` se tutti sono legati e provati.

Limite: con pacchetti in modalità modificabile (pip -e) o workspace npm la copia può caricare il codice attuale. Con `red-green` il criterio risulta non soddisfatto, mai accettato per errore; con `green-green` la prova alla baseline non è affidabile in quei progetti.

Un piano può citare un requisito con versione: `requirement: "docs/requisiti/x.md"`. In `criteria` vanno gli ID attivi di quel file. Caronte salva `requirementRef` (file, id, revisione e digest dei criteri); quello scritto da chi delega si scarta. Rifiuti: `requirement deve essere un file .md di docs/requisiti.`, `Requisito non trovato: <file>.`, `Requisito superato: <file>.`, `Criterio <id> assente o ritirato nel requisito <file>.`, `Un piano con requirement deve citare almeno un criterio.`

Dopo la review, `node .claude/routing/requirements.cjs accept <REVIEW_ID>` non scrive nulla: stampa le righe da incollare sotto `## Accettazioni`, e le incolla una delega. Hanno la riga solo i criteri con `tests` e soddisfatti. Rifiuti: `Il piano non cita un requisito.`, `La review non è provata: nessuna accettazione.`, `Requisito cambiato dopo il piano: <id>; prepara un nuovo piano.` L'accettazione non è firmata: rileva l'incoerenza, non la frode. Formato e `requirements.cjs status`: `docs/requisiti/README.md`.

## Test del worker

| Runner | Destinazione esplicita |
| --- | --- |
| `node` | `file` di test JavaScript o TypeScript (`.ts`, `.mts`, `.cts`; Node 22.18 o successivo, da 22.6 a 22.17 aggiunge `--experimental-strip-types`; `.tsx` e `.jsx` solo con Vitest o Jest) |
| `vitest`, `jest` | `file` di test e runner installato nel `node_modules` della root |
| `pytest` | `file` Python, con pytest disponibile nell’interprete corrente |
| `dotnet` | `file` del progetto test e `selector` con nome test pienamente qualificato, tramite filtro VSTest |
| `maven` | `file` del POM del modulo e `selector` della classe o del metodo `Classe#metodo`; con la ricevuta di qualità si usa `--test-command "mvn test <file src/test/java/...>"` |
| `gradle` | `file` wrapper e `task` preciso come `:modulo:test`, più `selector` pienamente qualificato |

Per Node, Vitest, Jest e pytest aggiungi `selector` quando solo alcuni test nel file sono impattati. Usa il nome esatto oppure, per pytest, il nodo del test come `TestParser::test_case`. Il singolo file basta se tutti i test in quel file sono pertinenti.

Test Python: il comando è `python -m pytest -p no:cacheprovider <file>`. Pytest e coverage servono nel progetto, Caronte non li installa; usa `.venv` o `venv` se c'è. Con pytest si tengono sempre tutti i test del piano. Il percorso leggero ammette pytest e i file `.py`. Nella ricevuta di qualità i dati stanno in `lintPython` e `python`.

Test Java: nel piano il test Maven ha `file` = `pom.xml` del modulo e `selector` = classe (con o senza package, anche `Classe#metodo`); la ricevuta lo traduce nel file `src/test/java/...` (un nome senza package deve essere unico nel modulo, altrimenti indica il nome completo). A ub-quality si passa `--test-command "mvn test <file src/test/java/...>"`: Caronte lo traduce nel comando Maven vero con `-Dtest`, con il wrapper `mvnw` se la radice lo contiene. Maven lavora offline: le dipendenze devono essere già in `~/.m2` (una volta `mvn -B test` nel progetto). La copertura è di JaCoCo 0.8.12 e non cambia il `pom.xml`. Prima di modificare il codice lancia `node tools/static-analysis/lint.cjs scan` con le classi compilate (`mvn -B -o test-compile`), dopo `node tools/static-analysis/lint-tools.cjs install spotbugs`. Il percorso leggero ammette i file `.java` di un solo modulo Maven. Una modifica a `pom.xml` o a più moduli richiede la catena ICM, con il messaggio `Modifica a pom.xml o a più moduli Maven: serve la catena ICM`. Il controllo verifica che i test siano davvero eseguiti: un report Surefire nuovo, altrimenti un nome di classe inesistente darebbe un verde falso. Nella ricevuta di qualità i dati stanno in `lintJava` e `java`.

Il worker esegue soltanto `node .claude/routing/delivery.cjs check <id>`. Per TDD ripete il comando mirato prima e dopo il fix. Le chiamate dirette a Bash e PowerShell dei subagent vengono bloccate fuori da quel comando. I profili in sola lettura usano Read, Grep e Glob. Per una diagnostica aggiuntiva, l’orchestratore può fornire un log circoscritto.

Indica `tests: []` e `noTestsReason` solo quando manca una verifica applicativa pertinente. Per un runner non supportato, l’orchestratore può eseguire direttamente le verifiche mirate o occuparsi dell’intervento se la delega richiede test che il worker non potrebbe svolgere. Le configurazioni personalizzate dei progetti e gli script di build possono ampliare il comportamento di un runner. L’orchestratore verifica la configurazione prima di approvare il piano.

## Dopo la consegna

1. L’orchestratore esegue `node .claude/routing/delivery.cjs review <id>`.
2. Apre il file `review.diff` indicato dall’output e legge tutti gli hunk pertinenti, inclusi quelli dei test. Controlla i file interessati, le modifiche alla logica e che le asserzioni dei test dimostrino il comportamento richiesto. Il comando confronta due alberi Git, gestendo codice già sporco, nuovi file e cancellazioni nel perimetro. Se una modifica non è testuale, verifica l’artefatto e il delta Git con lo strumento appropriato.
3. Controlla la ricevuta prodotta dal runner e il riepilogo JSON di `review`: diff presente/vuoto, esito di ogni test mirato, freschezza e prossimo controllo. `suite: not-run` indica che il comando di review non esegue la suite. Riporta a parte l’esito effettivo della suite nella consegna. `pass` riguarda i file e gli input dichiarati. `stale` significa che qualcosa è cambiato dopo i test. Per test mirati in stato `fail` o `not-run`, risolvi e ripeti una verifica mirata prima di accettare. Se un runner conserva un log su disco, apri il percorso indicato dalla ricevuta; altrimenti usa il riepilogo e il comando mirato per riprodurre il dettaglio. Il testo del worker è un segnale di stato. L’accettazione si fonda sul diff Git letto dall’orchestratore, sui risultati reali e sui criteri provati.
4. Dopo il controllo, solo l’orchestratore può avviare la suite completa. Se la fase usa ICM, l’orchestratore esegue il check ICM e salva l’handoff con i riferimenti necessari.

`review` chiude il piano attivo anche se il worker si è fermato prima di completare. Per proseguire con un’altra modifica, crea un nuovo piano. I diff e i log vengono conservati nei metadati Git sotto `claude-routing-work`. I controlli riguardano gli hook nativi registrati e i runner scelti. Un MCP o un hook esterno con un proprio esecutore segue la configurazione di quel componente.

## Metadati del brief e routing

- In INPUT, su righe proprie e fuori dai blocchi di codice: `INPUT_FILES: ["percorso/relativo"]` per gli input necessari già esistenti; per una fase ICM `ICM_RUN: percorso/run.json` e `ICM_STAGE: id` su righe separate; in ogni delega `ECC_QUERY:` con 3-6 parole chiave in inglese (le descrizioni degli strumenti sono in inglese) ed `ECC_TOOLS: ["nome"]` con gli strumenti dell'indice FastSkillRetrieval (skill, agent e comandi, ECC compresi). Se FSR trova strumenti pertinenti, ECC_TOOLS ne include almeno uno, salvo `FSR_SKIP: <motivo concreto>`; `ECC_TOOLS: []` solo se la ricerca non trova nulla. Il subagent li usa prima di cercarne altri.
- RIUSO: ogni delega di scrittura (CAPABILITY: write o REVIEW_ID, anche con LAVORO_LEGGERO) dichiara in INPUT, su una riga propria fuori dai blocchi di codice, la scelta di riuso. Forma: `RIUSO: <percorso>[#<simbolo>]` con da 1 a 3 componenti separati da virgola, percorsi relativi alla radice, oppure `RIUSO: nessuno: <motivo>` con un motivo di almeno 3 parole. Il validatore controlla solo forma, esistenza del file ed eventuale simbolo come parola intera nel testo: non valuta se il riuso è opportuno e `nessuno: <motivo>` è sempre accettato. Sono esenti le deleghe di sola lettura, quelle di architetto-icm (CAPABILITY: icm) e i brief che il validatore salta già. Per correzioni meccaniche, test e documenti basta `RIUSO: nessuno: nessuna funzione nuova`. Nel diniego, se esiste `tools/ptc-local/reuse-search.cjs`, il messaggio suggerisce di cercare prima con quel comando; la ricerca resta un suggerimento e non parte mai dall'hook. Decisione: `dec-20261227-riuso-scelta-scritta`.
- In VINCOLI scrivi `ROUTING: <classe>`. Ogni agent installato (kit, utente, plugin ECC, integrati) è ammesso se il suo modello resta entro il tetto della classe, ma general-purpose e claude sono negati quando esiste uno specialista installato per la classe o trovato da FSR (elenco con modello e classi: `node .claude/routing/policy.cjs`). Per superare il tetto o il modello e l'effort dell'agent aggiungi `ESCALATION: <tentativo precedente e nuova evidenza>`; una ricevuta check ICM fallita della fase vale come evidenza.

## Percorso leggero e debito di qualità

Per un lavoro piccolo il brief può portare, in INPUT, la riga `LAVORO_LEGGERO: <motivo di almeno 20 caratteri>` al posto di ICM_RUN e ICM_STAGE (mai insieme). Serve un piano con REVIEW_ID: senza piano il gate risponde «LAVORO_LEGGERO richiede un piano di consegna: indica REVIEW_ID dopo `delivery.cjs plan`, oppure usa ICM_RUN/ICM_STAGE.» Il piano ha almeno un test mirato. Le soglie su file e file di codice si leggono da `policy.json` (`lightPath`). I percorsi sensibili sono esclusi.

Le soglie valgono per balanced e strict; i file di test contano nel totale dei file, non tra quelli di codice. Il gate nega anche i percorsi sensibili elencati in `lightPath` e un OBIETTIVO ampio. Interruttore: `CARONTE_LIGHT=off` o `lightPath.enabled=false` spegne il percorso leggero e la catena ICM resta ammessa. Regola per il kit: nel repository Caronte (sorgente del kit) `.claude/settings.json`, che non viene distribuito, imposta `CARONTE_LIGHT=off`; nei progetti destinatari il percorso leggero resta quello predefinito e la catena ICM serve solo oltre le soglie o quando la sceglie chi delega.

Le soglie del percorso leggero misurano l'estensione del piano (file, percorsi sensibili, ampiezza dell'OBIETTIVO), non la difficoltà. Per un lavoro difficile ma piccolo, chi delega sceglie la catena ICM, che è sempre ammessa.

Il piano deve poter produrre la ricevuta di qualità. Se non può, il gate nega con «crapper e mutator non si possono eseguire» e indica i motivi: test con runner fuori da `qualityRunners`, runner diversi nello stesso piano, codice fuori da `qualityExt`, tool mancanti in `UB_TOOLS_DIR`. Si passa a una catena ICM. crapper e mutator sono sempre obbligatori sul codice consegnato. La ricevuta di qualità richiede test con runner in `lightPath.qualityRunners` (node, vitest, jest) e codice con estensione in `lightPath.qualityExt` (.js .cjs .mjs .jsx .ts .tsx .mts .cts).

L'esito del dryer si riporta sempre nel resoconto (handoff) di fase con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`, e ogni duplicazione nel codice modificato va motivata: il controllo della ricevuta rifiuta le coppie toccate senza motivo.

### Debito e rimedio

Se dopo il lavoro un file di codice differisce dalla baseline della radice, nasce un debito di qualità, anche senza review. Finché è aperto, ogni nuova delega di scrittura è negata finché non chiudi con `close` o deleghi con `RIMEDIO: <id>`.

1. Quando la ricevuta di test del piano è `pass` e fresca, chiudi con `node .claude/routing/light-path.cjs close <id>`. Non accetta `--tests`: usa tutti i test del piano e richiede la ricevuta di qualità per piano valida.
2. Per generarla: `node .claude/routing/quality-receipt.cjs review --plan <id>` e poi `node .claude/routing/quality-receipt.cjs check --plan <id>`. `check --plan` ricava i test dal piano. `--tests` è facoltativo e ammette solo un sottoinsieme: un test estraneo dà «tests fuori piano: <file>», e un sottoinsieme non basta a `close`.
3. In modalità piano `review` misura solo i file di codice che differiscono dalla base. Se nessuno differisce risponde «niente da misurare».
4. Rimedio leggero, con `RIMEDIO: <X>` e LAVORO_LEGGERO: il piano Y include i file di codice del debito (l'unione della catena) e i test del membro aperto, con pochi file di codice nuovi. Il gate crea il riferimento Git `refs/caronte/light/<radice>`. Genera la qualità con `review --plan <Y> --base light:<radice>` e poi `check --plan <Y>`; infine `light-path.cjs close <Y>`. Se la ricevuta di qualità ha un'altra base, `close` rifiuta con «QUALITÀ: rigenera con review --plan <Y> --base light:<radice> e poi check --plan <Y>.»
5. Rimedio via ICM, con `RIMEDIO: <X>`, ICM_RUN e ICM_STAGE: è sempre ammesso. La fase dichiara tra gli output i file di codice del debito; il debito passa alla fase e sono ammesse solo deleghe di quel run o `RIMEDIO: <X>`. Il verify della fase è `node .claude/routing/quality-receipt.cjs check <dir-fase>` e la base si scrive `review <dir-fase> --base light:<id>`. Subito dopo il check lancia `node .claude/routing/light-path.cjs settle <id>`: settle riesegue il controllo di qualità sulla directory di fase e scrive la chiusura solo se la ricevuta ICM è valida e la qualità copre i file di codice del debito, con la base attesa e i test del piano. Il testo del comando non vale come prova. Un marker malformato non chiude il debito.
6. Il debito decade (void) se nessun file di codice differisce più dalla baseline, con motivo `deleted` solo se tutti i file di codice sono eliminati.

Con `CARONTE_LIGHT=off` il rimedio leggero è negato; `close` e il rimedio via ICM restano disponibili.

### Problemi vecchi dell'analisi statica

Prima della delega lancia `node tools/static-analysis/lint.cjs old <file del piano>` e copia le righe in FATTI. Il worker corregge i problemi vecchi nella stessa fase, in un commit separato: `lint(<gravità>): <percorso> - <n> problemi (<regole>)`. Quelli rimasti vanno nell'handoff con id e motivo. Per i file `.py` vale Ruff 0.16.9 (`node tools/static-analysis/lint-tools.cjs install ruff`), con elenchi separati `ruff-baseline.json` e `ruff-exceptions.json`. Per i file `.java` vale SpotBugs 4.10.5 (`node tools/static-analysis/lint-tools.cjs install spotbugs`), con `spotbugs-baseline.json` e `spotbugs-exceptions.json`; servono le classi compilate.

### Stop dopo due correzioni fallite

Una correzione fallita è un piano revisionato che cambia almeno un file di codice e in cui un test mirato fallisce davvero (codice di uscita diverso da 0, senza errore di avvio). La causa è il test: runner e file, il selettore non conta. Dopo due correzioni fallite consecutive sullo stesso test, senza un suo pass in un piano di codice in mezzo, è negata la delega di scrittura che tocca quel test o i file di codice di quelle correzioni. Non contano timeout, errori di avvio, processi uccisi, ricevute obsolete o non eseguite, diff vuoto e piani di soli test (prova o fase rossa TDD). Contano anche i fallimenti lint con la stessa chiave in `lint-failed.json`; la chiave si azzera con un piano successivo che ha una lint completa senza quella chiave.

Per proseguire esegui una prova che dia esiti diversi se la premessa è falsa: un piano di soli test, chiuso con `delivery.cjs review` dopo l'ultimo fallimento. Poi scrivi in INPUT `PREMESSA: confermata|falsa <REVIEW_ID della prova> <strategia distinta o nuova ipotesi, almeno 20 caratteri>`. Con `incerta` lo stop resta e la domanda va all'utente. Se la correzione sbloccata fallisce ancora serve una nuova prova.

Il conteggio riparte al primo pass del test in un piano di codice e considera gli ultimi 40 piani revisionati; un piano illeggibile è ignorato. ESCALATION non sblocca lo stop e PREMESSA non giustifica un modello superiore. L'autopilota conserva il proprio limite di due check falliti per fase.

## Consegna isolata (opt-in)

Con la modalità isolata attiva (`caronte isolate enable`, mai attiva di default) la consegna cambia così; senza isolamento resta tutto quanto sopra, identico.

1. `plan` richiede almeno un test mirato e almeno un criterio di accettazione, file in HEAD e senza modifiche non committate, nessun file protetto o segreto. Esporta HEAD senza segreti in una **copia candidata fuori dal repository** (`CARONTE_ISOLATION_WORK` se assoluta e fuori dal repo; altrimenti `%LOCALAPPDATA%\caronte\candidates` o `$XDG_STATE_HOME/caronte/candidates`) e scrive in `plan.json` la chiave `isolation` (`candidateDir`, `baseCommit`, `exportDigest`). Il risultato riporta `candidateDir`: va nel brief del worker.
2. Il worker scrive **solo** nella copia candidata, sui file del piano, con Edit/Write; le scritture nell'albero reale sono negate, così `.git` (chiave HMAC e ricevute dell'host) non è leggibile e i segreti restano fuori. Per cancellare un file del piano usa `node .claude/routing/delivery.cjs remove <id> <percorso>`. Come shell ha soltanto `check` e `remove`.
3. `check` congela il candidato, esegue i test in una copia di verifica (confinata se il backend lo prevede) e scrive una ricevuta firmata HMAC legata ai digest del candidato e della patch; le copie temporanee vengono rimosse.
4. `review` ricongela il candidato a worker concluso e produce `candidate.patch` e `frozen.json`. `checks` è `pass` solo con ricevuta valida per quei digest, `stale` se il candidato è cambiato dopo il check, `not-run` senza check. Un file fuori dal piano dà `diff: rejected` e la copia resta da ispezionare.
5. Dopo la revisione del diff e il report del revisore, solo l'orchestratore esegue `node .claude/routing/delivery.cjs apply <id> <report.json> --confirm`: firma il report con la chiave host e applica la patch congelata al repository reale, rifiutando HEAD cambiato, conflitti sui file e report non approvati; poi rimuove la copia. `discard <id>` abbandona la consegna e rimuove la copia. L'approvazione vale solo per le prove correnti: il revisore copia nel report i campi di `binding` restituiti da `review` (tentativo, ricevuta, policy, criteri) e il proprio `reviewerId`, diverso dal worker; un valore diverso, una policy host cambiata o una ricevuta di un altro tentativo bloccano `apply`, un campo mancante è un avviso in osservazione e un errore in `enforce`. Un `apply` ripetuto con le stesse prove restituisce NOOP, che è storico e non vale come verifica ICM; se i file sono cambiati dopo l'apply si blocca (`stato-divergente`). Un'interruzione a metà viene ripresa dal journal.
