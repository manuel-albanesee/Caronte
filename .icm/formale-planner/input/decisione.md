# PR 17 e 18 (P08): planner con Z3 obbligatorio

Decisione prodotta da decisione-opus il 26/12/2026 (F01 e F07: T18). Vincolo di manuel: Z3 sempre, per ogni piano; se manca, scade o risponde unknown il piano è bloccato.

1. Il piano sta in `plan.dag.json` accanto a `run.json`, indicato dal campo facoltativo `formalPlan` del manifest. Se manca, si ricava dal manifest: una fase è un task, durata 1, scrittura nel worktree `main`, profilo della fase, stesse dipendenze. Z3 gira comunque.
2. Schema v1: `{schemaVersion, planId, horizon?, maxCost?, tasks: [{taskId, dependsOn, duration, deadline?, worktreeId, access, allowedProfiles, reservation?, stage}]}`. Campi sconosciuti, duplicati, riferimenti mancanti, cicli e troppi task danno FV_PLAN_INVALID prima della compilazione. Costi dei profili e budget residuo li dà l'host.
3. Vincoli SMT generati solo dal codice, con nomi `cN`; nessun identificativo del piano entra nel testo: inizio, orizzonte, scadenza, dipendenze, esclusione tra scrittori dello stesso worktree e tra prenotazioni condivise, profilo, budget.
4. Z3 dal solo manifest di formal-tools, checksum ricontrollato prima dell'avvio, senza shell, ambiente vuoto, durata, memoria e output limitati. Nessun download implicito.
5. Esiti: solo FV_PLAN_SAT con testimone ricontrollato da un validatore JS indipendente ammette. FV_PLAN_UNSAT riporta il core come ID e vincoli leggibili. FV_Z3_UNKNOWN, FV_Z3_TIMEOUT, FV_Z3_CRASH, FV_Z3_OUTPUT, FV_Z3_WITNESS, FV_Z3_MISSING, FV_Z3_ALTERED bloccano.
6. Il gate ICM chiama il planner: in `enforce` nega, in `observe` avvisa e registra. Le deleghe senza ICM non cambiano. Prima di ogni dispatch si ricontrollano dipendenze reali, budget e piano.
7. Ripianificazione: al massimo `maxReplans`; insieme dei task, dipendenze, profili, scadenze, costo massimo e orizzonte non cambiano (FV_PLAN_FROZEN, FV_PLAN_REPLAN_LIMIT).
8. Il confronto con l'enumerazione esaustiva sta nei test, indipendente dal codice distribuito. Fuori ambito: piani del percorso leggero (un solo task, senza scelte) e limiti di CPU del sistema operativo.
