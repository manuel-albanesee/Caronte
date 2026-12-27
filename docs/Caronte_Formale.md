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
