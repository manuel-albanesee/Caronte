# Controlli formali di Caronte

## A cosa serve
I controlli formali verificano le consegne con TLA+ e Z3. Oggi lavorano solo in osservazione: nessun controllo blocca il lavoro, registrano e mostrano cosa succederebbe. TLA+ e Z3 sono obbligatori: il planner non si può disattivare.

## Dove sta la policy
- Policy host: `~/.caronte/formal/policy.json`, oppure il percorso assoluto in `CARONTE_FORMAL_POLICY`. Deve stare fuori dal repository.
- File locale: `.claude/formal.local.json`. Può solo restringere la policy host: un valore più largo viene ignorato (FV_CONFIG_LOOSER). Non viene mai distribuito ed è in `.gitignore`.
- Senza policy host valgono i predefiniti, in osservazione.

## Campi (schemaVersion 1 obbligatorio)
| Campo | Valori | Predefinito |
|---|---|---|
| mode | off, observe, enforce | observe |
| requireIsolation | true, false | false |
| planner | required | required |
| solverTimeoutMs | 100..60000 | 1500 |
| maxTasks | 1..256 | 32 |
| maxReplans | 0..10 | 2 |
| lockWaitMs | 0..30000 | 1000 |
| drainTimeoutMs | 1000..600000 | 30000 |
| budgetMode | report, reserve | report |
| budgetLimitTokens | 10000..50000000 | 2000000 |
| budgetSlots | 1..256 | 16 |
| auditRetentionDays | 1..90 | 14 |

## Comando doctor
`caronte formal doctor [--json]` mostra modalità, fonti, digest, strumenti, Z3 e diagnosi. Non avvia nessuno strumento: di Z3 controlla solo l'impronta del file.

La riga Z3 dice `Z3: verificato`, oppure `Z3: mancante, nessun piano può essere dimostrato` o `Z3: alterato, nessun piano può essere dimostrato` (file diverso da quello installato).

Uscite: 0 nessun requisito attivo assente; 1 requisito attivo assente (in enforce: planner, strumenti, Z3 o policy host) o kit non installato; 2 uso errato.

## Planner
Il planner controlla che il piano di lavoro si possa eseguire: dipendenze, scadenze, worktree, accessi, profili e prenotazioni.

- Il piano si ricava dal manifest del run oppure si dichiara a mano: con `formalPlan` nel manifest o con un file `plan.dag.json`.
- Campi di ogni task: `taskId`, `dependsOn`, `duration`, `deadline`, `worktreeId`, `access`, `allowedProfiles`, `reservation`, `stage`.
- Z3 è sempre eseguito dal gate ICM. Se Z3 manca o è alterato, nessun piano può essere dimostrato.
- In enforce un piano non dimostrato blocca il gate. In observe il gate lascia passare, avvisa e registra l'esito in `.state-<runId>/plan-result.json`. Con mode off il planner non chiede nulla.
- Ogni piano non dimostrato lascia anche una riga in `<git-dir>/caronte/formal/audit/audit-AAAA-MM-GG.jsonl`: esito, codice e modalità, senza nomi di fasi né percorsi. I giorni oltre `auditRetentionDays` vengono cancellati.
- Codici di esito: l'esito dice se il piano è ammesso o quale guasto lo respinge (piano non valido, scadenza impossibile, Z3 mancante o alterato, tempo scaduto, risposta non riconosciuta). Ogni guasto del processo ha il suo codice e nessun guasto ammette il piano.
- Limite: vale per un piano dichiarato. Dopo il primo controllo ogni modifica conta, anche se il piano precedente era ammesso: al massimo `maxReplans` (0..10, predefinito 2). Restano sempre fissi l'insieme dei task, le dipendenze, i profili ammessi, le scadenze, `maxCost` e `horizon`: cambiarli dà FV_PLAN_FROZEN.
- Comando: `caronte formal plan <plan.dag.json|run.json> [--json]`. Uscite: 0 piano ammesso; 1 piano respinto o strumenti mancanti; 2 uso errato.

## Budget della sessione
- Un run è una sessione: ogni sessione ha il suo registro del budget.
- Il registro sta nella cartella Git comune, quindi lo condividono tutti i worktree dello stesso repository.
- `budgetMode`: `report` avvisa e non nega mai; `reserve` nega le deleghe che superano il limite.
- `budgetLimitTokens` è il limite di token della sessione. `budgetSlots` lo divide in quote: una delega ha una quota pari a limite diviso slot; una continuazione ha metà di quella quota.
- Consumo misurato: token letti dai messaggi del worker.
- Consumo stimato: se il transcript è incompleto si addebita almeno la quota.
- Consumo incerto: una prenotazione scaduta resta trattenuta finché non viene chiusa.
- Consumo duplicato: un messaggio già contato non si addebita di nuovo.
- Se consumo più impegni superano il limite, le ammissioni si sospendono fino a una nuova sessione. Il consumo resta registrato per intero.
- Comando: `caronte formal budget [--json]`.
- Nessun tetto reale del provider: il limite vale solo per le prenotazioni di Caronte.

## Installazione degli strumenti
- `caronte install-project` e `caronte update` scaricano TLA+ e Z3 nelle versioni fissate, ne controllano l'impronta e li mettono in `~/.caronte/formal-tools`. L'avvio di una sessione e gli hook non scaricano nulla.
- Se il download fallisce i file del kit restano installati, il riepilogo riporta l'errore e il comando esce con 1. Per riprovare: `node tools/formal-tools/formal-tools.cjs install`.
- `caronte install-project --verify` chiede che TLA+ e Z3 siano presenti e verificati.
- Java 11 o superiore serve solo a TLA+, cioè al gate con cui si sviluppa Caronte. Nel progetto lavora Z3: senza Java compare un avviso.
- I modelli TLA+ e il gate (`formal/`) restano nel repository di Caronte e non vengono installati.

## Tornare indietro
`caronte rollback [<backup>] [--dry-run]` riporta i file del kit a com'erano prima dell'ultima installazione che ha cambiato qualcosa. Con il nome di una cartella di `.claude-routing-backups` sceglie quel backup. Prima controlla tutto, poi scrive.

| Codice | Significato | Cosa fare |
|---|---|---|
| ROLLBACK_NONE | nessun backup | niente da ripristinare |
| ROLLBACK_PATH | nome del backup non valido | usa il nome di una cartella di `.claude-routing-backups` |
| ROLLBACK_LEGACY | backup di una versione precedente, senza impronte | copia i file a mano dal backup |
| ROLLBACK_CHANGED | file modificati dopo l'installazione | salva le tue modifiche, poi riprova |
| ROLLBACK_ACTIVE | una delega è ancora aperta | chiudila con `review` o `discard` |

Uscite: 0 ripristinato o niente da fare, 1 rifiutato, 2 uso errato. Restano come sono le dipendenze sulla macchina e lo stato di deleghe, budget e autopilota: una versione precedente del kit può non leggerlo.

## Prima di ogni nuova delega
L'autorizzazione si ricontrolla ogni volta. Una continuazione dell'autopilota non è un permesso di scrittura: la delega che segue passa di nuovo da gate della fase, planner, budget e piano di consegna.

## Codici di errore
| Codice | Significato | Cosa fare |
|---|---|---|
| FV_BUSY | un altro processo sta aggiornando la delega | riprova |
| FV_UNCERTAIN | lo stato della delega non si può dimostrare: nessun permesso | controlla con `node .claude/routing/state.cjs status`, poi `resume --confirm <generazione>` |
| FV_STALE, FV_RETIRED | l'evento appartiene a una delega già chiusa | prepara una nuova delega |
| FV_CONFLICT | la stessa richiesta è arrivata con un contenuto diverso | prepara una nuova delega |
| FV_IDENTITY | sessione o agent mancanti o diversi | delega da capo dal coordinatore |
| FV_LIMIT | troppe operazioni aperte insieme | attendi la fine di quelle in corso |
| FV_LOCK_UNSUPPORTED | il disco non permette il blocco dei file | usa un disco locale |
| FV_CONFIG_* | policy non valida o più larga di quella host | correggi il file indicato da `caronte formal doctor` |
| FV_POLICY_MISSING | in enforce manca la policy host | crea `~/.caronte/formal/policy.json` |
| FV_PLAN_INVALID | il piano ha un campo sbagliato | correggi il campo indicato |
| FV_PLAN_UNSAT | il piano è impossibile | cambia i vincoli elencati |
| FV_PLAN_FROZEN, FV_PLAN_REPLAN_LIMIT | la nuova versione cambia un campo fisso, o le modifiche sono finite | apri un nuovo run |
| FV_DISPATCH_STALE | una dipendenza non ha una ricevuta valida | ripeti il check di quella fase |
| FV_Z3_MISSING, FV_Z3_ALTERED | Z3 assente o diverso da quello installato | `node tools/formal-tools/formal-tools.cjs install` |
| FV_Z3_TIMEOUT, FV_Z3_UNKNOWN | nessuna risposta in tempo o nessuna decisione | semplifica il piano o alza `solverTimeoutMs` |
| FV_Z3_CRASH, FV_Z3_OUTPUT, FV_Z3_WITNESS | processo interrotto, risposta non riconosciuta o soluzione che non supera il ricontrollo | reinstalla Z3 e riprova |
| BUDGET_DENIED | la delega supererebbe il limite | chiudi le deleghe aperte |
| BUDGET_SUSPENDED | il consumo ha già superato una quota o il limite | apri una nuova sessione |
| BUDGET_CONFLICT, BUDGET_UNCERTAIN | prenotazione con contenuto diverso o registro illeggibile | prepara una nuova delega, controlla con `caronte formal budget` |

## Cosa è garantito su ogni piattaforma
| Controllo | Linux | Windows |
|---|---|---|
| Delega unica, generazione, budget, planner, ricevute | provato in CI | provato in CI |
| Copia candidata e applicazione del solo candidato revisionato | provato in CI con backend simulato | provato in CI con backend simulato |
| Isolamento reale del processo con Sandlock | da provare su kernel 6.12 o successivo | solo in WSL2 |
| Isolamento reale con MXC | non previsto | l'esecuzione dei test non è ancora disponibile |

Senza isolamento reale i controlli valgono per gli strumenti che passano dagli hook di Claude Code, non per un programma che scrive sul disco da solo.

## Che cosa è dimostrato sul budget
Una prova in Lean mostra che nessuna sequenza di operazioni, di qualunque lunghezza, rompe questi punti:

- il totale di consumi e prenotazioni resta entro il limite, oppure le ammissioni sono sospese;
- una delega ammessa sta sempre dentro il limite; con le ammissioni sospese non ne passa nessuna;
- la stessa richiesta ripetuta non prenota due volte;
- il tempo scaduto non libera una quota; per annullarla serve la prova che il lavoro non è partito.

Il codice viene confrontato con il modello su 1.917 passi registrati. Restano affidati ai soli test: messaggi contati due volte, scrittura su disco e blocco dei file, tempo di grazia, numeri oltre 2^53. Nessuna prova riguarda il limite reale del provider.
