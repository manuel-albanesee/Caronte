# F08 — collaudo parziale

Per ripetere la suite dei test modificati dalla root del worktree, impostare `HOME` sulla directory degli strumenti formali e `CARONTE_BOOTSTRAP_ASSET_DIR` sulla directory degli archivi verificati, poi eseguire:

```sh
node --test --test-reporter=tap $(cat evidence/F08/changed-tests.txt)
```

Con Z3 e archivi bootstrap locali: 361 test, 335 passati, 26 falliti, nessuno saltato. Le fixture storiche in processo simulano esplicitamente le guardie host, lasciando intatte le guardie runtime. Restano fallimenti nei processi figli del drain, negli scenari installati, in doctor e in quattro casi inflight; la suite non è verde. Il test integrato esercita generazione, riparazione e freschezza su fixture, non dimostra l'enforcement end-to-end. Nessuna attestazione di completamento F08.

Aggiornamento: la fixture doctor ora copia anche `state.cjs`; la suite doctor isolata passa 31/31. Un tentativo di fixture per processi figli ha prodotto ulteriori errori e attese: non è stato mantenuto, per non attenuare i test negativi. La suite completa resta non verificata dopo questa modifica; i 26 fallimenti indicati sopra richiedono ancora analisi.

Aggiornamento dopo merge M00S (base `47555b0`): elenco test rigenerato dai file `.test.cjs` modificati rispetto a `main`, 42 file. Con HOME e directory archivi locali configurate, 542 test eseguiti: **516 passati, 26 falliti, 0 saltati**. I fallimenti comprendono 8 casi drain, 4 inflight, 12 install-distribution e 2 light admission. I log grezzi non sono conservati perché contengono percorsi temporanei. La suite non è verde e F08 non è completata.
