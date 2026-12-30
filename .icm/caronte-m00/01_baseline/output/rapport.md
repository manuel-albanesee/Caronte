# M00.01 — Baseline

Revisione: d75f0f5374c9220a0d428f91d8334aeb57971a57. Due checkout puliti allo stesso SHA riproducono gli esiti.

Senza solver: 35 test, 32 passati, 3 skip; la causa dichiarata è Z3 non installato. Con Z3 4.13.3 installato in HOME dedicata: 35 passati, zero skip su entrambi i checkout. L'installer ufficiale ha verificato SHA256 degli archivi; il trasporto curl è stato sostituito con copie locali dei medesimi archivi.

I tre test esplicitamente marcati real in tests/planner-z3.test.cjs eseguono il binario Z3: scadenza, confronto con enumerazione di 60 piani e gate ICM/CLI. Gli altri test del planner usano mock di spawn, risposte fittizie o non invocano il solver; tests/plan.test.cjs esercita funzioni pure. Il test CLI generale avvia un processo Node reale, ma questo non dimostra l'esecuzione di Z3. I log completi distinguono ciascun caso.

L'helper formal-lab elimina CARONTE_FORMAL_TOOLS: una prima ripetizione con quella variabile ha quindi saltato gli stessi tre test. Il comando riproducibile con solver disponibile nel percorso predefinito è HOME=<home-dedicata> node --test tests/plan.test.cjs tests/planner-z3.test.cjs.
