# F06.02 — integrazione del registro M07.04

Base `bedc45f`. Applicati i commit M07.04 `0e807f3` e `ca2fc0d` come `94f66e2` e `d17ec07`, senza conflitti. Il primo aggiunge la copertura di tracciamento F02 al registro; il secondo allinea rapporto e ricevuta. Gli hash già presenti nell'inventario coincidono con le fonti effettive dopo l'integrazione: non sono stati rigenerati o alterati.

Con `CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated`, `node --test tests/f0602-inventory-followup.test.cjs tests/f0602-release-diagnostic.test.cjs tests/formal-coverage.test.cjs` ha dato 26 pass, nessun fail o skip. Il test B01 usa il solver Z3 reale. L'inventario rimane diagnostico, non attestato e senza autorità di rilascio; questo controllo non rivaluta il gate F09.
