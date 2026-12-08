# 03_collegamento — test del collegamento opt-in del runner confinato

Il coordinatore ha già modificato `.claude/routing/delivery.cjs` (funzione `testSpawn`, usata in `check`) e `.claude/routing/icm.cjs` (funzione `verifySpawn`, usata in `check`). Con `CARONTE_ISOLATION=1` i test/verificatori passano da `confinedSpawnSync` del modulo indicato in `CARONTE_ISOLATION_MODULE` (percorso assoluto di `isolated-delivery.cjs`); senza opt-in il comportamento resta `spawnSync`. Con opt-in e modulo assente/non assoluto/non caricabile, o backend non configurato, l'esito è bloccato (status null + error BLOCCATO), mai esecuzione non confinata. Lo stdout/stderr restituito come stringa viene scritto nel log.

Compito: scrivere SOLO `tests/isolation-wiring.test.cjs` (e l'handoff). Non modificare delivery.cjs, icm.cjs né i moduli di isolamento: se trovi un difetto, descrivilo nell'handoff.

Casi (repo/progetto sintetici in tmpdir; per ICM copia o costruisci un run.json minimo con una fase che verifica `node -e "process.exit(0)"`; per delivery un repo git sintetico con piano e test node banale. Esegui gli script reali via `node .claude/routing/icm.cjs check ...` / `delivery.cjs check ...` con env controllato e CLAUDE_PROJECT_DIR sul progetto sintetico):
1. Senza opt-in: check ICM e delivery passano come prima (regressione).
2. Opt-in senza CARONTE_ISOLATION_MODULE: check fallisce con messaggio BLOCCATO modulo-isolamento-mancante; il verificatore NON viene eseguito (prova con un file marcatore che il comando creerebbe).
3. Opt-in con modulo non assoluto o inesistente: fallisce, marcatore assente.
4. Opt-in con modulo valido ma senza CARONTE_ISOLATION_BACKEND: fallisce BLOCCATO backend-mancante, marcatore assente.
5. Opt-in con backend `fake` e CARONTE_ISOLATION_ALLOW_FAKE=1: il check passa, lo stdout del figlio compare nel log, la ricevuta è valida (status pass). Se il backend fake non permette il comando scelto, adatta il comando e annota il limite.
6. Opt-in con backend `sandlock` o `mxc`: fallisce BLOCCATO, marcatore assente.
Stop: test verdi (skip motivati) e handoff con limiti.
