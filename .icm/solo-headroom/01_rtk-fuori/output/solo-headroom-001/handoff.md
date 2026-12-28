# Handoff 01_rtk-fuori (solo-headroom-001)

Dryer: 0 coppie toccate, 0 motivate, 167 non toccate, log b3a70884b7b1

## Esito
RTK non è più un componente di Caronte. L'installazione toglie gli hook RTK autonomi (con copia dei settings utente) e lascia GateGuard da solo su Bash. Headroom fissato alla 0.46.0.

## Log di azioni e motivi
- rtk-setup.cjs: ritiro degli hook puri; quelli combinati con altri comandi restano e sono segnalati. Motivo: non si cancella un comando dell'utente.
- rtk-permissions.cjs: regole `rtk ...` tolte dai permessi, quelle dell'utente conservate.
- install.cjs: `--rtk-path` rifiutato con spiegazione; `--verify` risponde false finché resta un hook RTK, senza scrivere.
- gateguard-rtk.cjs: non avvia più RTK. Il nome resta perché le registrazioni già installate puntano lì.
- sync-dependencies.cjs: messaggio di avvio diviso in funzioni provate; tolto un doppio punto con telemetria spenta. Hook provato come processo.
- Test con Git spostati in tests/rtk-aggiornamento.test.cjs: nella copia di lavoro del mutator Git manca e i file in .claude/hooks non venivano misurati.
- Helper temporanei sostituiti con tempDir di formal-lab: tolte le duplicazioni segnalate.

## Mutator
Nove sopravvissuti equivalenti (`??` cambiato in `||` su valori mai vuoti), motivati in review.json. Un sito non coperto e motivato: il testo di errore in `start` quando la cache non è scrivibile (non equivalente, non provato).

## Debito accettato (c8)
`install` in install.cjs ha CRAP oltre il limite e mutanti sopravvissuti già prima di questo lavoro: qui cambia di poche righe. Il verify della fase accetta solo le righe di quella funzione.

## Limiti
- Nel container gli hook del kit non sono attivi: `delivery.cjs check` non eseguito, test lanciati direttamente.
- Suite completa: 4153 riusciti, 1 fallito (mavenCoverageRun reale con mvn), che fallisce anche sulla base a7444ee3. Eseguita sul commit 64fc7ff2; dopo sono cambiati solo un testo e i test di rtk-autonomo, rilanciati.

## Problemi dell'analisi statica esistenti (0 nuovi)
- 3321568a39caff00 (headroom-setup.cjs, espressione regolare in probeHeadroom): funzione non cambiata da questa fase.
- 7f5db1369df70f82 (install.cjs, ternario annidato): dentro `install`, debito c8.
- fc9d36f457f23512, 2d30fa62bd162e74 (tests/routing.test.cjs, assegnazioni annidate): si eseguono solo su Windows, qui la correzione non sarebbe provabile.
