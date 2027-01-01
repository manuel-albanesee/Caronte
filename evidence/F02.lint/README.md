# Correzione lint dopo CI F02

Correzioni locali ai nove rilievi della CI: le classi regex ASCII sono state riscritte con le abbreviazioni equivalenti JavaScript; le espressioni annidate sono state separate; l'import inutilizzato è stato rimosso. Nel test delle categorie il valore del ciclo è ora passato a `fixture(kind)`: cambia il test, che prima ripeteva quattro volte la sola categoria `guard`, non la logica di produzione.

`targeted.log`: 96 test passati, nessuno skip, Z3 reale 4.13.3, HOME e PATH dedicati. `test.log`: suite allargata prima dell'ultima riscrittura equivalente del costrutto nell'hook, 151 passati e 7 falliti. `baseline.log`: le due suite coinvolte eseguite su worktree isolato del commit precedente 0249364, 55 passati e gli stessi 7 falliti. Sei riguardano il blocco host non fidato nei test legacy di reuse; uno riguarda differenze nella matrice F09. I log sono sanificati. Le suite erano già fallite prima della correzione; non si afferma che la suite completa passi.

Le ricevute M02, M04 e F02.01 sono istantanee storiche: mantengono gli hash originali dei file della rispettiva prova, non attestano gli hash di questa revisione. Il nuovo file `hashes.json` registra i file aggiornati e i log di questa verifica. ESLint e plugin non sono installati in questo ambiente; la verifica CI lint non è stata rieseguita localmente. Nessuna review finale né push.
