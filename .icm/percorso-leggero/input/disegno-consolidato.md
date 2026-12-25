# Percorso leggero predefinito con ricevuta di qualità imposta: disegno consolidato

Base del repository: commit `80d6f0e`. Questo documento unisce le tre consegne di disegno: la terza prevale sulla seconda e la seconda sulla prima. Dopo la chiusura della fase 01 (commit `ce2d673`) si sono aggiunte due decisioni sul debito di qualità (criteri 28-44): la seconda, che usa `changedRanges` come unico criterio di «file diverso» per ricevuta, debito e void, prevale sulla prima. Riaprono la fase 01 su tre zone di `quality-receipt.cjs` e cambiano il ciclo del debito della fase 02. Due precisazioni successive fissano che `void.json` si scrive solo a grant chiuso e che un rimedio non ancora revisionato non è un debito finché il debito che rimedia è aperto (sezioni 7 e 8). Le parti superate sono state tolte. Basta da solo a chi implementa. Le scelte tecniche sono già prese. Le scelte della sezione 0 sono confermate dall'utente e l'implementazione ha il via libera. I punti che richiedono una verifica sono raccolti in fondo, in «Punti aperti».

## 0. Decisioni e scelte confermate dall'utente

Decisioni già prese dall'utente:
- il percorso leggero salta ICM anche per i lavori medi; la catena completa resta per i lavori grandi o rischiosi;
- crapper e mutator si eseguono sempre sul codice consegnato: non esiste uno stato «non applicabile» e nessuna consegna di codice chiude il debito senza ricevuta di qualità (decisione dell'utente: «i test mutator e crapper devono essere sempre eseguiti»);
- l'implementazione delle 6 fasi ha il via libera dell'utente.

Scelte **confermate dall'utente**. Sono tutte in questo punto. Un valore diverso riporta le fasi interessate ad architetto-icm.
1. **ICM sempre nel repository di Caronte (sorgente del kit).** Si ottiene con `.claude/settings.json` = `{"env":{"CARONTE_LIGHT":"off"}}`. Il file non è distribuito: `install.cjs` esclude `.claude/settings*.json` dagli asset del kit. I progetti destinatari restano con il percorso leggero acceso: il blocco di `CLAUDE.md` copiato da `install.cjs` (riga 141) non impone ICM sempre.
2. **Soglie.** 4 file in tutto, di cui al massimo 2 di codice, in balanced; 2 e 1 in strict. Stanno in `.claude/routing/policy.json` sotto `lightPath`.
3. **Runner diversi da node: respinta dall'utente.** Un piano con codice è ammesso nel percorso leggero solo se crapper e mutator si possono eseguire (criterio c2, sezione 4); altrimenti la delega è negata e serve una catena ICM. Non esiste uno stato «non applicabile».

## 1. Idea

Il percorso leggero diventa la regola predefinita. A deciderlo è il codice, non il motivo scritto da chi delega: il marcatore `LAVORO_LEGGERO` vale solo se il piano di consegna (delivery.cjs) rispetta soglie deterministiche. Quando un piano leggero ha modificato codice, nasce un debito di qualità legato al suo REVIEW_ID. Finché il debito è aperto, la sola nuova delega di scrittura ammessa è quella di rimedio. La logica sta in un modulo nuovo, `.claude/routing/light-path.cjs`; i file esistenti si toccano il meno possibile.

## 2. Configurazione in policy.json

Si aggiunge il blocco `lightPath`, con questa forma e questi valori:

```json
"lightPath": {
  "enabled": true,
  "minReason": 20,
  "thresholds": {
    "balanced": { "maxFiles": 4, "maxCode": 2 },
    "strict": { "maxFiles": 2, "maxCode": 1 }
  },
  "sensitivePrefixes": [".claude/", ".icm/", ".github/", "install.cjs", "previous-files.json", "package.json"],
  "qualityExt": [".js", ".cjs", ".mjs"],
  "docExt": [".md", ".txt", ".json", ".yml", ".yaml", ".toml"]
}
```

- La modalità (balanced o strict) è quella già calcolata dalla policy: `CARONTE_DELEGATION`, con default da `policy.json`.
- `CARONTE_LIGHT=off` può solo restringere. `CARONTE_LIGHT=on` non abilita il percorso leggero se `lightPath.enabled` vale `false`.
- Il blocco `largeTask` già presente (parole chiave) si riusa per il criterio h.
- `qualityExt` elenca le estensioni di codice per cui oggi si produce la ricevuta di qualità; `docExt` le estensioni di documentazione e configurazione senza logica. Entrambe servono al criterio c2.

## 3. Modulo `.claude/routing/light-path.cjs`

Funzioni esportate:
- `classify(policy, objective)` restituisce `{ size: 'large'|'normal', why }`. Vale `large` se l'OBIETTIVO contiene una parola di `largeTask.keywords`, oppure ha almeno 5 percorsi di file, oppure ha almeno 1200 caratteri. `why` riporta la parola, il numero di percorsi o la lunghezza.
- `gate(policy, root, meta, plan, ctx, env)` restituisce `{ ok: true, mode: 'light'|'icm'|'remedy-light'|'remedy-icm' }`, oppure lancia un errore con reason `icm_gate`. Sostituisce `policy.cjs:215-220`. Scrive `light.json` (mai sul piano di una fase ICM di rimedio) e, quando concede un rimedio, crea o riusa il ref `refs/caronte/light/<radice>` con `lightRef`; per il rimedio via ICM scrive anche `transferred.json` con il commit di base (sezione 6).
- `debt(root)` restituisce il debito aperto (`{ id, codeFiles, baseline, transferred? }`) oppure `null`, calcolato dai file di stato (sezione 6) e dal confronto `changedRanges` dei file sulla baseline della radice (sezione 7). `codeFiles` contiene solo i file di codice esistenti che differiscono da quella baseline; per un titolare risalgono la catena fino alla radice e non includono mai i file dei rimedi a valle. Senza review di delivery del titolare il debito si ricalcola a ogni lettura e non si scrive nulla. La lettura può scrivere `superseded.json` (sezione 8) e, solo con la review di delivery del titolare presente, `void.json` (sezione 7): è un effetto collaterale dichiarato.
- `qualityReady(plan, lightPath, toolsDir)` restituisce `{ ok: boolean, motivi: string[] }` (criterio c2, sezione 4). `toolsDir` è `UB_TOOLS_DIR`, con il default di `ub-quality.cjs`. Non esiste un esito «non applicabile».
- `close(root, id, opts)`: chiusura del debito (sezione 7).
- `settle(root, id)`: estingue un debito trasferito quando la fase destinataria ha una ricevuta valida (sezione 7).
- `void`: dichiara decaduto il debito, solo a grant chiuso (review di delivery del titolare presente): `{ reason: 'deleted' }` quando tutti i file di codice del debito sono eliminati, altrimenti `{ reason: 'baseline' }` quando nessun file di codice del debito differisce più dalla baseline della radice (sezione 7). `void` è una parola riservata: la funzione ha un altro nome interno (per esempio `voidDebt`) ed è esportata come proprietà `void`.
- Riga di comando: `node .claude/routing/light-path.cjs close <id>` (senza `--tests`), `node .claude/routing/light-path.cjs settle <id>` e `node .claude/routing/light-path.cjs status`. Exit 0 se riesce, 1 se rifiuta, 2 per un errore d'uso.

Per riconoscere file di codice e test si riusano `SUPPORTED` e `TEST_PATTERN` di `quality-receipt.cjs`. Ai fini delle soglie un file è «di codice» se la sua estensione è in `SUPPORTED` oppure è `.cs`, e non è un test secondo `TEST_PATTERN`. Un file non di test con estensione fuori da `SUPPORTED`, diversa da `.cs` e assente da `lightPath.docExt` (per esempio `.rb`) è negato nel percorso leggero dal criterio c2: non passa per configurazione.

## 4. Criteri del gate

Il gate concede il percorso leggero solo se valgono tutti questi criteri:
- **a. Marcatore.** In INPUT c'è `LAVORO_LEGGERO: <motivo>` con un motivo di almeno 20 caratteri (dopo `trim`), senza ICM_RUN né ICM_STAGE. ICM_SKIP resta negato come oggi (`policy.cjs:212-214`).
- **b. Soglie.** Il piano ha al massimo `maxFiles` file, e tra questi al massimo `maxCode` di codice (test esclusi). I valori sono quelli della modalità corrente.
- **a2. Piano.** Esiste un piano di consegna (REVIEW_ID con `delivery.cjs plan`). Con piano mancante la delega è negata.
- **c. Test.** Il piano ha almeno un test mirato (qualsiasi runner accettato da `testCommand` di delivery) e non ha `noTestsReason`.
- **c2. Qualità eseguibile.** Se il piano contiene codice (almeno un file non di test con estensione fuori da `docExt`), crapper e mutator devono potersi eseguire: `qualityReady(plan, lightPath, toolsDir).ok`. La delega è negata se vale anche uno solo di questi casi:
  - un test del piano ha `runner` diverso da `node` (anche nei piani misti);
  - un file non di test ha un'estensione fuori da `lightPath.qualityExt` e fuori da `docExt` (per esempio `.ts`, `.cs`, `.py`, `.rb`);
  - manca un tool in `UB_TOOLS_DIR` (solo controllo di esistenza su filesystem, come `checkTools` in `tools/ub-quality/ub-quality.cjs:22-24`; il gate non esegue i tool).
  Un piano di sola documentazione o configurazione (tutti i file non di test in `docExt`) è ammesso con qualsiasi runner e non crea debito: resta l'esenzione di `CLAUDE.md` per documentazione e configurazione senza logica.
- **d. Criteri.** Il piano dichiara criteri di accettazione.
- **e. Percorsi sensibili.** Nessun file del piano inizia con un prefisso di `sensitivePrefixes`.
- **f. Debito.** Nessun debito aperto, salvo una delega di rimedio (sezione 8). Per un rimedio leggero il gate richiede che il piano includa tutti i file di codice esistenti del debito (l'unione della catena) e i test node del membro aperto; quando concede il rimedio crea o riusa `refs/caronte/light/<radice>`.
- **g. Interruttore.** `env.CARONTE_LIGHT !== 'off'` e `lightPath.enabled !== false`.
- **h. Ampiezza.** `classify(policy, OBIETTIVO).size !== 'large'`.

Non c'è un criterio di sovrapposizione con i run ICM aperti: è stato eliminato. Restano al giudizio di chi delega le fasi dipendenti, il rischio semantico (sicurezza, migrazione di dati) e la scelta volontaria di ICM, che è sempre ammessa.

Una delega con ICM_RUN e ICM_STAGE senza `RIMEDIO` segue le regole di oggi; in più è negata se esiste un debito aperto, salvo il caso del debito trasferito (sezione 8).

Il gate non esegue test né tool di qualità. Legge piano, policy, file di stato e l'esistenza dei tool in `UB_TOOLS_DIR` (criterio c2) e lancia solo comandi git: lettura dello stato, `git show <baseline>:<file>` tramite `changedRanges` di `quality-receipt.cjs` per stabilire quali file differiscono dalla baseline (nascita, codeFiles e void), `git commit-tree` e `git update-ref` per il ref `refs/caronte/light/<radice>` di entrambi i rimedi. Non usa `git diff --quiet`.

Una delega chiesta mentre il grant di una consegna precedente è ancora attivo (worker al lavoro, nessuna review) è negata da `delivery.cjs authorize` con «Chiudi la delega scrivibile precedente con review <id>.»: è l'effetto atteso del grant, non un errore del coordinatore. Dopo la review di quella consegna il gate valuta il debito.

L'hook `validate-agent-brief.cjs` deve passare al gate l'OBIETTIVO del brief (oggi non lo passa a `checkRouting`) e riconoscere le chiavi `LAVORO_LEGGERO` e `RIMEDIO` in `inputMetadata` (riga 39).

## 5. Messaggi

Tutti i rifiuti hanno reason `icm_gate`. Testi:
- Mancano ICM e marcatore: «Ogni delega di scrittura richiede un run ICM (ICM_RUN e ICM_STAGE) oppure, per un lavoro entro le soglie, LAVORO_LEGGERO: <motivo>.» Seguono i run aperti, come oggi.
- Piano mancante: «LAVORO_LEGGERO richiede un piano di consegna: indica REVIEW_ID dopo `delivery.cjs plan`, oppure usa ICM_RUN/ICM_STAGE.»
- Motivo corto: «LAVORO_LEGGERO richiede un motivo di almeno 20 caratteri.»
- Marcatore insieme a ICM: «Usa LAVORO_LEGGERO oppure ICM_RUN/ICM_STAGE, non entrambi.»
- Soglie: «Lavoro non leggero: il piano <id> dichiara N file (M di codice), soglia <max>/<maxCodice> in <modo>. Usa una catena ICM (sviluppo-icm).»
- Senza test: «Lavoro non leggero: il piano <id> non ha test mirati.»
- Qualità non eseguibile (c2): «Lavoro non leggero: crapper e mutator non si possono eseguire sul piano <id> (<motivi>). La ricevuta di qualità oggi richiede test node e codice <qualityExt>. Senza ricevuta il debito non si chiuderebbe. Usa una catena ICM: la fase di codice si chiude solo con una ricevuta di qualità valida.» I motivi, separati da «; », sono: «test <file> con runner <r>», «<file>: estensione <ext> senza ricevuta di qualità», «tool mancanti in <dir>: <nomi>».
- Percorso sensibile: «Lavoro non leggero: <file> è un percorso sensibile (<prefisso>). Usa una catena ICM.»
- Interruttore spento: «Percorso leggero disattivato (CARONTE_LIGHT=off o lightPath.enabled=false): usa una catena ICM.»
- Obiettivo ampio: «Lavoro non leggero: l'OBIETTIVO risulta ampio (<parola|N percorsi|lunghezza>). Usa una catena ICM.»
- Debito aperto: «Debito di qualità aperto sul piano <id> (<file>). Chiudilo con `node .claude/routing/light-path.cjs close <id>` oppure delega il rimedio con RIMEDIO: <id> in INPUT.»
- Rimedio su debito inesistente: «Il debito di <id> non esiste o è già chiuso.»
- Secondo rimedio: «Esiste già un rimedio aperto (<id2>).»
- Rimedio leggero oltre soglia: «RIMEDIO: <X> ammette al massimo <n> file di codice nuovi oltre a quelli di <X> (fuori: <file>); oltre, usa RIMEDIO: <X> con ICM_RUN/ICM_STAGE.»
- Rimedio leggero senza i file o i test richiesti: «RIMEDIO: <Y> deve includere tra i file <file mancanti> e tra i test <test mancanti>.»
- Rimedio ICM senza file del debito: «RIMEDIO via ICM: la fase <stage> di <manifest> deve dichiarare tra gli output <file di X mancanti>.» Contano solo i file di codice del debito che esistono.
- Debito trasferito: «Debito di <X> trasferito alla fase <stage> di <manifest>: sono ammesse solo deleghe di quel run o RIMEDIO: <X>.»
- Rimedio leggero con interruttore spento (P7 deciso, messaggio dedicato): «Percorso leggero disattivato: per il debito di <X> usa RIMEDIO: <X> con ICM_RUN/ICM_STAGE oppure `node .claude/routing/light-path.cjs close <X>`.»
- `check --plan` con test estranei: «tests fuori piano: <file>».
- `review <dir-fase> --base light:<X>` senza stato: «transferred.json mancante per <X>»; con ID non valido: «ID non valido: <X>».
- `review --plan <Y> --base light:<X>` con ref assente: «ref light:<X> assente: concedi il rimedio dal gate» (exit 2); con un `--base` diverso da `light:<id>`: «--base non ammesso con --plan» (exit 2); con X non UUID: «ID non valido: <X>», controllato prima di comporre il ref.
- `review --plan <Y>` senza file da misurare: «nessun file di codice del piano <Y> differisce dalla base <base>: niente da misurare» (exit 1).
- `check --plan` con `baseCommit` incoerente: «baseCommit di review.json non corrisponde alla base ammessa (<baseRef|baseline del piano>)».
- `check --plan` con un file revisionato e poi riportato alla base: «<file> in review.json non differisce più dalla base: rigenera review».
- `check --plan` con un file escluso dalla review e poi modificato: «<file> assente da review.json» (o da quality.json).
- `close` di un rimedio con ricevuta di qualità su una base diversa da `light:<radice>`: «QUALITÀ: rigenera con review --plan <Y> --base light:<radice> e poi check --plan <Y>.»
- `settle` rifiutato: «settle <X>: la fase <stage> di <manifest> non ha una ricevuta valida con quality-receipt.cjs check nel verify; il debito resta aperto.»
- `close` rifiutato: «close <id>: la ricevuta di test è <fail|stale|not-run>; il debito resta aperto. Delega il rimedio con RIMEDIO: <id>.» Con ricevuta di test `pass` ma ricevuta di qualità assente o non valida: «close <id>: ricevuta di qualità del piano mancante o non valida (quality-receipt.cjs check --plan <id>); il debito resta aperto.»

Testi da aggiornare in `policy.cjs`:
- `routingHint` (riga 554): «obblighi: ogni delega di scrittura in una fase ICM (ICM_RUN, ICM_STAGE) oppure, entro le soglie del percorso leggero, LAVORO_LEGGERO con piano e test mirato; specialista…», più la frase del limite in forma breve. Per un lavoro `large` resta «prepara un run ICM».
- `blockReason` (riga 526): «… piano delivery.cjs plan, fase ICM (ICM_RUN/ICM_STAGE) o LAVORO_LEGGERO entro le soglie, e ROUTING: <classe> …».

## 6. Stato del debito

I file di stato stanno nella directory di stato di delivery, `<git-dir>/claude-routing-work/<id>/` (`locate(root).state`), quindi fuori dal worktree:
- `light.json` = `{ id, remediates?, codeFiles }`: lo scrive il gate quando concede un percorso leggero o un rimedio leggero; `codeFiles` sono i file di codice del piano. Non si scrive per il piano di una fase ICM di rimedio;
- `quality-ok.json` = `{ esito: 'ok', sha }`: lo scrive `close` solo dopo ricevuta di test e ricevuta di qualità valide; non esiste un altro esito;
- `void.json` = `{ reason: 'baseline'|'deleted' }`: lo scrive il controllo di ritorno alla baseline, solo con la review di delivery del titolare presente; `reason` c'è sempre, `'deleted'` quando tutti i file di codice del debito sono eliminati, `'baseline'` quando nessun file di codice esistente del debito differisce; la scrittura è idempotente;
- `superseded.json` = `{ by }`: lo scrive il gate quando il debito passa a un rimedio;
- `refs/caronte/light/<radice>`: commit riproducibile della baseline della radice della catena, creato o riusato da `lightRef(root, radice)`. `lightRef` valida la radice con il pattern UUID degli ID di delivery, crea un commit senza genitore dal tree `baseline` della radice (il tree dei soli file esistenti del piano, `delivery.cjs:54-65` e `:214`) con `git commit-tree`, con identità e data fisse passate per env, e lo protegge con `git update-ref`. Lo chiama il gate quando concede un rimedio leggero e `transfer` per il rimedio via ICM. In `review --plan <Y> --base light:<radice>` la fase 01 legge solo questo ref;
- `transferred.json` = `{ manifest, stage, baseCommit, ref }`: lo scrive solo `transfer`, per un rimedio via ICM, dopo `lightRef`. In `review <dir-fase> --base light:<X>` la fase 01 legge `baseCommit` da questo file;
- `settled.json` = `{ esito: 'icm', manifest, stage, receiptSha256, at }`: lo scrive il gate o `settle` quando la fase destinataria ha una ricevuta valida; `receiptSha256` è lo sha256 del file di ricevuta ICM.

Le funzioni `plan`, `authorize`, `review` e `testCommand` di delivery.cjs non si toccano. Lo stato si calcola leggendo il `review.json` del piano (`diff`, `changed`, `checks`), la baseline del piano e la ricevuta `test.json`. In questo documento «review di delivery» è `<git-dir>/claude-routing-work/<id>/review.json`, non `quality/output/review.json`, che può esistere a grant aperto.

## 7. Ciclo del debito

**Criterio di «diverso».** Un file di codice differisce dalla baseline della radice se esiste nel worktree e `qr.changedRanges(root, baselineRadice, rel)` vale `'new'` oppure ha lunghezza maggiore di 0. È lo stesso criterio della ricevuta per piano (sezione 9): i soli fine riga non contano, perché `changedRanges` li normalizza. In `quality-receipt.cjs` si aggiunge l'helper `differs(root, base, rel, spawn)` che lo implementa; il modulo usa `changedRanges` o `differs` e non `git diff --quiet`.

**Nascita.** Esiste un debito sul piano X se:
- c'è `light.json`;
- almeno un file di codice del piano differisce dalla baseline della radice, oppure c'è la review di delivery con `diff: present` e almeno un file di codice in `changed`, qualunque sia l'esito di `checks` e di `acceptance`. Il debito nasce quindi anche senza `review.json`: una consegna autorizzata che modifica codice senza review crea debito e la delega successiva è negata;
- non ci sono `quality-ok.json`, `void.json`, `superseded.json` né `settled.json`.

Non nasce debito con `diff: empty`, né quando la review isolata ha esito `rejected` (`iso.rejected` in `review.json`). Un piano isolato non applicato non crea debito, perché il worktree non differisce. I file del debito (`codeFiles`) sono i file di codice esistenti che differiscono dalla baseline della radice; per un rimedio sono l'unione della catena. I file eliminati sono esclusi da `codeFiles` e dallo sha dei file (`filesDigest`). Per un rimedio non ancora revisionato la nascita segue la sezione 8.

**Estinzione con `close <id>`.**
- Richiede la ricevuta delivery check (`test.json`) con esito `pass` e fresca: `tree` uguale all'albero attuale degli input del piano.
- Richiede sempre anche la ricevuta di qualità per piano valida: si esegue `quality-receipt.cjs check --plan <id>`, che usa tutti i test del piano. `close` non accetta `--tests` (P11 deciso). Senza ricevuta di qualità valida `close` fallisce e non scrive `quality-ok.json`.
- Per un rimedio richiede anche che la ricevuta di qualità abbia `baseRef` uguale a `light:<radice>`; altrimenti rifiuta con «QUALITÀ: rigenera con review --plan <Y> --base light:<radice> e poi check --plan <Y>.»
- Se X dichiara file che non ha modificato, la ricevuta misura solo quelli che differiscono e `close` riesce senza rimedio.
- Se riesce, scrive `quality-ok.json` con lo sha dei soli file esistenti. La chiusura è definitiva: le modifiche successive di quei file non riaprono il debito.
- Con test `fail`, `stale` o `not-run`, oppure senza ricevuta di qualità valida, fallisce e il debito resta aperto.

**Estinzione per ritorno alla baseline.** Se nessun file di codice del debito differisce più dalla baseline della radice (criterio di «diverso»), `codeFiles` è vuoto. Il void è definitivo e si scrive solo a grant chiuso, cioè con la review di delivery del titolare: `{ reason: 'baseline' }` se nessun file di codice esistente differisce, `{ reason: 'deleted' }` se tutti i file di codice sono eliminati. Prima della review il debito si ricalcola a ogni lettura e senza differenze non risulta, senza scrivere nulla. `reason` c'è sempre, con i soli valori `'baseline'` e `'deleted'`; la scrittura è idempotente. `void` per eliminazione vale solo quando sono eliminati tutti: se resta un file di codice che differisce, il debito si chiude con `close` e ricevuta, e tutti i test del piano devono passare. Se l'unico cambiamento sono i fine riga, il debito non risulta e, con la review di delivery presente, decade con `{ reason: 'baseline' }`.

**Estinzione per rimedio.** Vedi la sezione 8.

**Estinzione del debito trasferito (P8 deciso).** Alla delega successiva il gate, oppure `light-path.cjs settle <X>`, legge la ricevuta check della fase destinataria. Se è valida e il verify della fase contiene `quality-receipt.cjs check`, scrive `settled.json`: l'estinzione è definitiva e non si riapre se la ricevuta poi decade. Se la ricevuta decade prima di essere osservata, il debito resta aperto: per questo si lancia `settle` subito dopo il check della fase.

**Interruttore spento.** Con `CARONTE_LIGHT=off` o `enabled=false`, il controllo dei debiti resta attivo e `close` resta disponibile. Il rimedio leggero è negato; quello via ICM è ammesso.

## 8. Rimedio

**Rimedio leggero** (`RIMEDIO: X` più `LAVORO_LEGGERO`):
- i file di test non contano per le soglie;
- il piano del rimedio Y deve includere tutti i file di codice esistenti del debito (l'unione della catena) e i test node dell'ultimo membro aperto; altrimenti il gate nega con «RIMEDIO: <Y> deve includere tra i file <…> e tra i test <…>.»;
- sono ammessi al massimo `maxCode` file di codice nuovi rispetto al debito; i file già presenti nel debito sono sempre ammessi. La soglia totale `maxFiles` non si applica (P10 deciso);
- quando concede il rimedio, il gate crea o riusa `refs/caronte/light/<radice>` con `lightRef`;
- restano obbligatori l'esclusione dei percorsi sensibili, almeno un test e i criteri;
- il criterio c2 si applica a tutti i file e a tutti i test del piano del rimedio: un rimedio leggero con un test non node, con codice fuori da `qualityExt` o con tool mancanti è negato con il messaggio c2;
- è ammesso un solo rimedio aperto, cioè un `light.json` con `remediates` e senza review di delivery;
- un rimedio concesso e non ancora revisionato non è un debito finché il piano che rimedia resta il titolare; diventa titolare alla propria review con `diff: present` oppure, se il titolare viene chiuso o decade prima, subito, con l'unione dei file della catena fino alla radice e la regola di nascita ordinaria. I codeFiles di un titolare non includono mai i file dei rimedi a valle;
- alla prima review di Y con `diff: present`, qualunque file contenga (test compresi), X, se era ancora aperto, diventa `superseded` (`superseded.json { by: Y }`) e il debito passa a Y, con l'unione dei file della catena e la baseline della radice;
- se Y ha `diff: empty`, Y non è un debito e il titolare resta X;
- la qualità di Y si genera con `review --plan <Y> --base light:<radice>` e `check --plan <Y>`; `close Y` usa il `test.json` di Y;
- in una catena X, Y, Z il ref resta `refs/caronte/light/<X>`, Z include X∪Y e `close Z` misura le righe cambiate da X e da Y;
- se Y riporta un file di X alla baseline della radice, quel file esce da `codeFiles`; se non resta nulla il debito non risulta e, con la review di delivery del titolare presente, decade con `void.json { reason: 'baseline' }`; altrimenti serve un nuovo rimedio o `close`.

**Rimedio via ICM** (`RIMEDIO: X` più ICM_RUN e ICM_STAGE):
- è sempre ammesso, anche oltre le soglie e con l'interruttore spento;
- la fase deve dichiarare tra i suoi output i file di codice esistenti del debito; il gate chiama allora `transfer`, che crea o riusa il ref con `lightRef` e scrive `transferred.json`;
- il gate non scrive `light.json` per il piano di una fase ICM di rimedio: non si apre una seconda catena e il rimedio ICM si estingue solo con `transferred.json` e `settled.json`;
- da quel momento sono ammesse solo le deleghe dello stesso run e quelle `RIMEDIO: X`;
- la check della fase usa come base `--base light:<X>` (P3 deciso), scritto in modo letterale da architetto-icm nel manifest della fase di rimedio;
- una ricevuta valida della fase estingue il debito con `settled.json` (sezione 7). La validità si legge con `valid(loadRun(root, manifest), stage).ok` di `icm.cjs`, e il verify della fase deve contenere `quality-receipt.cjs check`.

In entrambi i rimedi, se un tool è presente ma fallisce, non nasce ricevuta di qualità e il debito resta aperto.

## 9. Qualità per piano

- `quality-receipt.cjs review --plan <id> [--base light:<X>]` e `quality-receipt.cjs check --plan <id> [--tests <file...>]`. `check --plan` ricava i test node dal piano; `--tests` è facoltativo e deve coincidere con i test del piano o esserne un sottoinsieme, altrimenti errore «tests fuori piano». Un sottoinsieme non basta a `close`.
- La fase 01, in modalità `--plan`, misura i file di codice del piano che esistono e hanno almeno un intervallo cambiato, o sono nuovi, rispetto alla base della ricevuta. La base è la baseline del piano, oppure `light:<id>`, l'unico `--base` ammesso. Se nessun file differisce, `review` fallisce con `niente da misurare`. `review.json` registra `baseRef`. `check` verifica che `baseCommit` corrisponda a `baseRef` e ricalcola gli output sul worktree. Un file escluso e poi modificato risulta assente dalla ricevuta. Un file revisionato e poi riportato alla base richiede una nuova review. Il debito leggero e il void usano lo stesso criterio, `changedRanges`, sulla baseline della radice.
- Due casi distinti di `light:<X>`. In modalità fase (`review <dir-fase> --base light:<X>`) la base è `baseCommit` di `<stato>/<X>/transferred.json`; se il file manca dà errore esplicito; se la fase destinataria è nota si controlla che coincida con quella di `transferred.json`, altrimenti è un limite dichiarato. In modalità piano (`review --plan <Y> --base light:<X>`) X deve corrispondere a `/^light:([A-Za-z0-9._-]+)$/`, si valida come UUID con `validId` prima di comporre il ref, e la base è `rev-parse --verify refs/caronte/light/<X>^{commit}`; un ref assente è un errore d'uso (exit 2), che l'implementazione ottiene convertendo l'errore di `revParse` in `UsageError`; ogni altro `--base` è «--base non ammesso con --plan» (exit 2). `transferred.json` non serve in modalità piano.
- In `check --plan` il controllo della base si fa solo in modalità piano: `t.base(review.baseRef || undefined)` deve coincidere con `review.baseCommit`. Una `review.json` senza `baseRef` (formato precedente) si confronta con la baseline del piano. Se il ref light manca durante `check`, la ricevuta è rifiutata (exit 1). In modalità fase il controllo non si applica e la regola «nessuna riga cambiata in <file>» resta invariata; in modalità piano non scatta più, sostituita dall'esclusione dei file che non differiscono.
- Le ricevute stanno in `<git-dir>/claude-routing-work/<id>/quality/output/` (`quality.json`, `review.json`, `logs/`), quindi non compaiono nel worktree.
- `ub-quality.cjs` deve accettare un `--receipt` assoluto: alle righe 368 e 379 `path.join(o.root, o.receipt, …)` diventa `path.resolve(o.root, o.receipt, …)`. Senza questa modifica un percorso assoluto verrebbe concatenato alla root.
- `qualityReady` (criterio c2) vale `ok` se tutti i test del piano hanno runner node, tutti i file non di test sono in `qualityExt` o in `docExt` e i tool esistono in `UB_TOOLS_DIR`; altrimenti restituisce i motivi calcolati e il gate nega. Lo usa il gate, non `close`. Non esiste uno stato «non applicabile»: un piano con codice o produce la ricevuta di qualità o non entra nel percorso leggero.
- Documentazione o configurazione senza logica (tutti i file non di test in `docExt`) non crea debito, quindi `close` non serve.

## 10. Frase del limite

Va nei documenti `CLAUDE.md`, `.claude/routing/CONSEGNA.md` e `doc/14-Benchmark.md`:

> Le soglie del percorso leggero misurano l'estensione del piano (file, percorsi sensibili, ampiezza dell'OBIETTIVO), non la difficoltà. Per un lavoro difficile ma piccolo, chi delega sceglie la catena ICM, che è sempre ammessa.

## 11. Criteri di accettazione

1. Delega con `LAVORO_LEGGERO` di almeno 20 caratteri e piano con 1 sorgente e 1 test fuori dai percorsi sensibili: ammessa.
2. Motivo di 19 caratteri: negata con il messaggio sul motivo.
3. Marcatore più ICM_RUN: negata.
4. Piano con 5 file, oppure con 3 file di codice: negata con il messaggio di soglia. In strict bastano 3 file o 2 di codice.
5. Piano con `.claude/skills/x/SKILL.md`: negata come percorso sensibile.
6. Piano senza test o con `noTestsReason`: negata.
7. Interruttore spento (`CARONTE_LIGHT=off` o `enabled=false`): negata. `CARONTE_LIGHT=on` non abilita contro `enabled=false`.
8. Review con codice e `checks: fail` oppure `acceptance: blocked`: nasce il debito e una nuova delega senza RIMEDIO è negata. Con `diff: empty` o con `rejected` il debito non nasce.
9. RIMEDIO con X di 4 file: 2 test nuovi più i soli file di codice di X, ammesso; 1 sorgente nuovo in balanced, ammesso; 3 sorgenti nuovi, negato con l'indicazione della via ICM; con un secondo rimedio aperto (`light.json` con `remediates` e senza review di delivery), negato.
9b. Rimedio via ICM: ammesso anche oltre le soglie e con l'interruttore spento; deleghe dello stesso run ammesse, di un altro run negate; una ricevuta valida della fase estingue il debito; una fase che non dichiara `X.codeFiles` è negata.
10. Debito trasferito a Y con l'unione dei file alla prima review di Y con `diff: present` (qualunque file, test compresi); con `diff: empty` di Y il debito resta su X. Un rimedio Y senza review non è un debito finché X è il debito aperto; se X viene chiuso o decade prima della review di Y, Y segue la regola di nascita ordinaria (sezione 7) con l'unione della catena, compresi i file nuovi di Y.
11. Dopo un `close` riuscito, una modifica dei file non riapre il debito.
12. `codeFiles` riportati alla baseline della radice (nessun file differisce secondo `changedRanges`): se esiste la review di delivery del titolare il debito decade con `void.json { reason: 'baseline' }`; senza review non si scrive nulla e il debito non risulta finché nessun file differisce.
13. `close` con test `fail`, `stale` o `not-run` fallisce. `close` con delivery check `pass` ma senza ricevuta di qualità valida fallisce. Dopo ogni rifiuto `quality-ok.json` non esiste. `check --plan` con ricevuta valida restituisce exit 0 (oggi restituisce exit 2).
14. Non regressione: ICM_SKIP resta negato e le deleghe ICM senza debito passano invariate.
15. OBIETTIVO con «migrazione», oppure di almeno 1200 caratteri, con piano di 1 sorgente: negato dal criterio h.
16. Interruttore spento con debito preesistente: `close` funziona e il rimedio leggero è negato.
17. `LAVORO_LEGGERO` con piano mancante: negato con reason `icm_gate` e il messaggio «piano di consegna».
18. Rimedio via ICM: `transferred.json` con `baseCommit` e ref `refs/caronte/light/<X>`; X modifica un file, lo si committa, `review --base light:<X>` dà `ranges` non vuoti; senza `transferred.json` fallisce; un ID non UUID è rifiutato prima di creare file o ref.
19. `close <id>` senza `--tests` usa tutti i test del piano; `check --plan` con test estranei fallisce con «tests fuori piano».
20. `settle <X>` con ricevuta valida della fase destinataria scrive `settled.json`; il debito non si riapre se la ricevuta decade; senza ricevuta valida il debito resta aperto.
21. Banco: braccio B con `CARONTE_LIGHT=off`, C e default con `CARONTE_LIGHT=on`, entrambi espliciti; A senza la variabile; nessuna ancora letterale su `policy.cjs` o sull'hook; `tests/caronte-bench-runner.test.cjs` verde.
22. Un sorgente `.js` con test vitest, e un piano misto con un test node e uno vitest: negati con il messaggio c2 («test <file> con runner vitest»).
23. Un piano con un sorgente `.cs`, `.ts` o `.rb`: negato con il messaggio c2 («estensione <ext> senza ricevuta di qualità»).
24. Un piano di soli file `.md` con un test vitest: ammesso; la sua review non crea debito.
25. `UB_TOOLS_DIR` vuoto e piano con codice: negato con il messaggio c2 («tool mancanti in <dir>»).
26. Un rimedio leggero con un test vitest: negato con il messaggio c2.
27. Il modulo non ha alcun esito `non-applicabile`: né `qualityReady`, né `close`, né `quality-ok.json` lo producono.
28. `review --plan <Y> --base light:<X>` più `check --plan <Y>` danno intervalli non vuoti su un file cambiato solo da X; il file è misurato con CRAP e mutanti sopravvissuti.
29. `review --plan` con un `--base` diverso da `light:<id>`, oppure con `light:<X>` e ref `refs/caronte/light/<X>` assente: exit 2 con il messaggio della sezione 5.
30. Gate di un rimedio leggero il cui piano non include un file di codice esistente del debito o un test node del membro aperto: negato con «RIMEDIO: <Y> deve includere …».
31. Rimedio Y di soli test con review `diff: present`: X diventa superseded; `close Y` riesce con `test.json` pass fresco e ricevuta di qualità su `light:<X>`.
32. `close Y` con ricevuta di qualità generata sulla baseline di Y: rifiutato con «rigenera con review --plan <Y> --base light:<radice>».
33. Consegna autorizzata che modifica codice senza review: il gate rileva il debito e nega la delega successiva. Dopo il ripristino dei file, finché manca la review di delivery, il debito non risulta e `void.json` non esiste; se il file viene rimodificato il debito riappare. Con la review presente il ripristino scrive `void.json { reason: 'baseline' }`.
34. Piano isolato non applicato: nessun debito.
35. Un file del piano eliminato e uno modificato: `review --plan` e `check --plan` non lanciano errori e misurano il file rimasto; `filesDigest` non fallisce.
36. Tutti i file di codice del debito eliminati: con la review di delivery presente `void.json { reason: 'deleted' }`; senza review nessun debito e nessun file scritto. Se resta almeno un file di codice che differisce, niente void: il debito si chiude con `close` e ricevuta, e tutti i test del piano devono passare.
37. Il rimedio ICM non crea `light.json` per il piano della fase; il gate non vede una seconda catena aperta.
38. Catena X, Y, Z: il ref è `refs/caronte/light/<X>`; Z deve includere X∪Y; `close Z` misura le righe cambiate da X e da Y.
39. X dichiara `a.js` e `b.js` e modifica solo `a.js`: `review --plan` elenca solo `a.js`, `check --plan` riesce, `close X` riesce senza rimedio.
40. `b.js` modificato dopo la review: `check --plan` rifiuta con «b.js assente da review.json».
41. Nessun file del piano differisce: `review --plan` esce con 1 e «niente da misurare»; nel percorso leggero il debito non nasce e non si scrive nulla; se era nato e la review di delivery esiste, decade con `void.json { reason: 'baseline' }` (nessuna chiamata a `review --plan`).
42. Un file revisionato e poi riportato alla base, in un piano con almeno un altro file che differisce: `check --plan` rifiuta con «non differisce più dalla base: rigenera review».
43. `baseCommit` di `review.json` alterato: `check --plan` rifiuta con «non corrisponde alla base ammessa».
44. Un file con soli cambi di fine riga è escluso dagli output della ricevuta e da `debt.codeFiles`; se è l'unico cambiamento il debito non risulta, e con la review di delivery presente decade con `void.json { reason: 'baseline' }`.

La fase 01 copre il lato ricevuta dei criteri 28, 29, 35, 39-44 (con `quality-receipt.cjs` usato direttamente). La fase 02 copre i criteri 1-13, 15-20, 22-27 e 28, 30-44 lato modulo (gate, debito, close, void, ref).

I test dei criteri preparano un proprio `UB_TOOLS_DIR` temporaneo (con i tool finti per i casi ammessi, vuoto per il criterio 25) e non dipendono dai tool installati sulla macchina. Con `UB_TOOLS_DIR` popolato, i criteri di ammissione 1, 9 e 9b restano soddisfacibili con test node e sorgenti `.js`/`.cjs`.

## 12. Fasi, ordine e file di controllo

Le fasi e i file sono nel manifest `.icm/percorso-leggero/run.json`. I file di controllo (`.claude/routing/`, `.claude/hooks/`, `.claude/settings.json`) li scrive il worker nel clone candidato; il coordinatore legge il diff e li applica in questo ordine:
1. `.claude/routing/quality-receipt.cjs` (fase 01);
2. `.claude/routing/light-path.cjs` (fase 02);
3. `.claude/routing/policy.cjs`, `.claude/hooks/validate-agent-brief.cjs`, `.claude/routing/policy.json`, `.claude/settings.json` (fase 03);
4. `.claude/routing/CONSEGNA.md` (fase 05).

Sei fasi: 01 qualità per piano, 02 modulo, 03 routing, 04 banco, 05 documenti, 06 verifica finale. Fra la 03 e la 04 il test del banco è rosso e non si pubblica sul branch di lavoro.

Prima di questa catena il modulo `light-path.cjs` non è attivo: le fasi del run usano ancora le regole ICM di oggi.

Hash `sha256` dei file del kit alla base `80d6f0e`, da aggiungere a `previous-files.json` (fase 05) perché le installazioni esistenti si aggiornino. Vanno nel gruppo `sidebarHashes`, come elenco per percorso (in coda se esiste): `knownHashes` di `install.cjs` (righe 67-68) legge solo i gruppi della lista fissa `hashGroups`, e un gruppo nuovo richiederebbe di modificare `install.cjs`. Scelta dell'architetto da confermare.

| File | sha256 a 80d6f0e |
|---|---|
| `.claude/routing/quality-receipt.cjs` | `f087cd10c9a257206b7a542f5be4807fc986c80b2c0d53def9a72c2e30a86e69` |
| `tools/ub-quality/ub-quality.cjs` | `4f6e3d3e2e00a80183453c4fcb5a5ef3babc269746c79237c72c7aafb9e3e62c` |
| `.claude/routing/policy.cjs` | `2d0c14c15958ec99bb2ba28b9d83fd1f1f62a154deac09c06a35e5386ab1ece4` |
| `.claude/routing/policy.json` | `aac639f85629808461c2909b7145f1dc6a913be22c95accc72dff816c83d85e6` |
| `.claude/hooks/validate-agent-brief.cjs` | `35bd3015c2abf8dc1ac16c2a698981ad082f4b1f330e0c74ab1324bae55f53f0` |
| `.claude/routing/CONSEGNA.md` | `94154ad08cdd6b464dc5a3a5c63b5d8f40f9b688369cc372818c45c7d7067ef8` |
| `.claude/skills/implementa/SKILL.md` | `76a69e42764e79d80e6a863439517c1e219836957480b78aa153f46a714fade2` |
| `.claude/skills/sviluppo-icm/SKILL.md` | `8aa9595a10e41d1ab1662523bda715342ee0d4e8d5956db40c198c65c8e645a6` |

Note:
- `light-path.cjs` è nuovo e non ha hash precedenti.
- `.claude/settings.json` è escluso dagli asset del kit.
- `CLAUDE.md` è gestito con marcatori e non ha hash; il blocco arriva ai progetti destinatari.
- L'hash precedente di ub-quality a `e374daa` (`7a95f68…`) è già presente.

## 13. Esclusioni

- In `install.cjs`: `install()` (CRAP 253). In `delivery.cjs`: `testCommand()` (46), `snapshotAt()` (20), `plan`, `authorize`, `review`.
- Gli altri run ICM e le loro ricevute.
- `tools/caronte-bench/review.cjs` e i file del banco non elencati nella fase 04; `.icm/bench-kit` e il suo protocollo.

## 14. Rischi accettati

- **Un lavoro spezzato in tanti lavori leggeri consecutivi.** Il debito serializza le consegne ma non le vieta.
- **Un lavoro medio con passi dipendenti**, per esempio schema, poi migrazione, poi consumatore, eseguito come tre lavori leggeri. Non c'è un gate tra i passi né un manifest da cui riprendere. Mitigazione: chi delega sceglie ICM; il criterio h intercetta parole come «migrazione».
- **Debito trasferito con ricevuta decaduta prima di essere osservata**: resta aperto; mitigazione: `settle` subito dopo il check.
- **Lettura che scrive.** `debt` e il gate possono scrivere `superseded.json` e `void.json` durante una lettura dello stato: effetto collaterale dichiarato, idempotente. `void.json` si scrive solo con la review di delivery del titolare presente.
- **Scrittura diretta dopo un void o un close.** Una modifica senza grant dei file di un debito già decaduto (`void.json`) o chiuso (`quality-ok.json`) non riapre il debito: la segnala l'hook di fine turno. Limite dichiarato.
- **Rimisura dei file di X dopo `close X`.** Se X viene chiuso prima della review del rimedio Y, il debito di Y nasce con l'unione della catena e rimisura anche i file di X con base `light:X`. Limite dichiarato.
- **Rimedio che riporta un file della radice alla baseline.** Il file esce dal debito; se non resta nulla il debito non risulta e, con la review di delivery del titolare, decade con `void.json { reason: 'baseline' }`; altrimenti l'uscita è un nuovo rimedio Z o `close`.
- **Durata della suite completa** entro 600 s non misurata: se la supera, la fase 06 torna ad architetto-icm, senza togliere test.
- **Soglie 4/2 non misurate** sui lavori del benchmark: vanno riviste con la telemetria.
- **Progetti con soli test non node** (per esempio vitest): oggi non possono consegnare codice, né nel percorso leggero (criterio c2) né con una fase ICM che abbia `quality-receipt.cjs check` nel verify, perché `quality-receipt.cjs` accetta solo `node --test`. Il supporto di altri runner per crapper e mutator è lavoro futuro e richiede l'autorizzazione dell'utente.

## 15. Punti aperti (da verificare)

Decisi e tolti da questo elenco: P1 (banco, fase 04), P3 (`--base light:<X>`), P7 (messaggio dedicato), P8 (`settled.json`), P10 (niente `maxFiles` nel rimedio), P11 (`close <id>` senza `--tests`).

- **P2. Ricevute dei run chiusi.** Cambiare `quality-receipt.cjs`, `ub-quality.cjs`, `policy.cjs`, l'hook e `previous-files.json` invalida le ricevute già chiuse che li hanno tra input od output: `autopilota-agent-message/01`, `autopilota` 02-03, `bench-kit` 02-04 e 08, `kit-difetti` 01-02 e probabilmente 03.
- **P4. Reset di `claude-routing-work`.** Cancellare la directory cancella anche i debiti. Limite dichiarato.
- **P5. Propagazione dell'env.** Che l'`env` di `.claude/settings.json` arrivi agli hook va provato con un test oppure dichiarato «non verificato».
- **P6. Altri runner e linguaggi.** Vitest e gli altri runner, e il codice fuori da `qualityExt`, sono negati nel percorso leggero (criterio c2) e non chiudono una fase ICM con ricevuta di qualità. Il formato della copertura e il supporto dei binari esterni per .py, .java, .go e .rs non sono verificati. Limite dichiarato; l'estensione è lavoro futuro da autorizzare.
- **P9. CRAP.** Il CRAP di `inputMetadata` e delle estrazioni da `checkRouting` va misurato con crapper.
- **hashGroups.** La scelta `sidebarHashes` per gli 8 hash regge finché `install.cjs` legge quel gruppo; da confermare.
- **Fase destinataria di `light:<X>`.** Se la check non conosce la fase, la coincidenza con `transferred.json` non si controlla: limite dichiarato (solo modalità fase).
- **Piano con file assenti.** `delivery.cjs` `tree(files)` (righe 54-65) considera solo i file esistenti, quindi un piano con file eliminati ha una baseline valida: verificato in lettura, da coprire con il criterio 35.
