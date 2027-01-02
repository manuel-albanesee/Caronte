# M03.04 — aggiornamento CI circoscritto

La [run 53147365650, job Ubuntu 22.04 164578552079](https://github.com/manuel-albanesee/Caronte/actions/runs/53147365650/job/164578552079), head `e2bb88f156195ef4a92dcd0821e1ce9aae8321e2`, riporta PASS per il test 2211 `pubblicazione host con stato privato e builder separato`. La suite intera riporta 4192 pass, 103 fail e 12 skip; lint e Lean passano, formal fallisce. Il commit CI non è disponibile come oggetto Git locale per un confronto indipendente.

La fixture multi-UID usa `publishBudgetedCertifiedGrant`, verifica una quota riservata legata al digest, retry senza doppia prenotazione, conflitto per digest diverso, diniego della seconda richiesta e protezione del ledger privato dai tentativi del worker. Questa è evidenza positiva per il percorso specifico, non prova dell'autorizzazione di produzione.

| Task | Valutazione delimitata |
|---|---|
| M03.04.01 | Test contabili storici positivi; rimane parziale la ripianificazione integrata. |
| M03.04.02 | Binding digest, quota e retry positivi nella fixture host; integrazione produttiva e distinzione revisioni ancora aperte. |
| M03.04.03 | Test storici positivi con callback fidate per compensazione e stato incerto; la nuova fixture non prova tutti i casi di errore o crash integrati. |
| M03.04.04 | Test storici positivi per contesa e riavvio; la nuova fixture verifica diniego di seconda richiesta, non riconciliazione completa dopo crash. |

Le limitazioni locali precedenti, tra cui Docker non disponibile nel tentativo originario, rimangono storiche. M03.04 e M03.05 restano parziali: non sono dimostrati `delivery.authorize` di produzione, trasporto autenticato degli hook nativi, recupero integrato o Windows. Si veda anche `evidence/M03.03.partial/ci-e2bb88f.md` per le impronte locali della fixture e l'ambito host.
