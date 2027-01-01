# M02.02.03

Il runtime richiede la ricevuta ICM valida per le dipendenze semantiche e un binding con rilascio confermato per i conflitti; le prove includono riavvio, guasto, assenza e ripetizione del binding.

I 69 test elencati nel log passano. Il test runtime usa un solver simulato per pubblicare un testimone verificato e disattiva temporaneamente il gate del planner per produrre una ricevuta ICM reale senza solver esterno; la validazione della ricevuta e le transizioni dei grant sono reali. Lo stato locale consente una sola delega attiva per worktree, anche per task indipendenti. Un arresto dopo la chiusura e prima della conferma può lasciare il successore in attesa. Una nuova delega dello stesso task richiede una nuova soluzione.

La suite grant-concurrency passa 14 test con fixture locali esplicite: policy e verificatore sono simulati nel processo principale e nei figli, mentre lock, file e processi della prova restano reali. Il runner segnala MaxListenersExceededWarning durante lo stress test; il test passa.
