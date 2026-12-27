# PR 15 e 16 (P07, R6): registro delle prenotazioni di token

Decisione prodotta da decisione-opus il 26/12/2026 (F07: T17, T29; F10: T29).

1. Run = sessione (hash). Un registro per run in `<git-common-dir>/caronte-budget/<run>.json`, condiviso tra i worktree, scritto in modo atomico sotto il proprio lock. Contiene solo hash e numeri. Unità: token (input + output + scrittura cache).
2. Limite L (`budgetLimitTokens`) e numero di quote (`budgetSlots`) in configurazione; vince il valore minore tra quello registrato e quello configurato. Quota di una delega L/slots, di una continuazione la metà.
3. Transizioni: reserve ammessa solo se C + R + q <= L; stesso ID e stesso contenuto idempotente, contenuto diverso conflitto; timeout trattiene la quota; settle solo con consumo osservato; cancel solo con prova di mancato uso; un consumo oltre quota è registrato per intero e sospende le ammissioni fino a una nuova sessione.
4. `report` (predefinito) registra e avvisa, non nega mai: una prenotazione eccedente è registrata con quota 0. `reserve` nega. Registro illeggibile: `reserve` nega, `report` avvisa.
5. Prima la prenotazione, poi la delega: i due lock non sono mai annidati. Delega rifiutata con certezza: prenotazione annullata. Esito incerto: quota trattenuta.
6. Prove di consumo: misurato, stimato (transcript incompleto: almeno la quota), ignoto (resta trattenuto), duplicato (messaggio già contato, escluso).
7. PR 16: collegamento a delega, telemetria, autopilota, `caronte formal budget`, doctor; R6a con posizione nel log al posto dell'istante; R6b: con policy.json illeggibile il coordinatore non legge e non scrive fuori da `.claude/routing`.
8. Nessun tetto reale del provider: senza interposizione su ogni chiamata il limite vale solo per le prenotazioni. Fuori ambito: budget per run ICM su più sessioni, costi in denaro.
