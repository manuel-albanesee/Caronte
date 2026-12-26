# Handoff 02_aggancio (stop-correzioni-001)

Base 553e31a. Test, CLAUDE.md, CHANGELOG.md e previous-files.json scritti dai worker implementazione-sonnet. Le tre righe dell'hook e la sezione di CONSEGNA.md le ha applicate il coordinatore, perché `.claude/hooks` e `.claude/routing` sono riservati all'orchestratore. Diff letto dal coordinatore.

## Azioni e motivi

- `validate` chiama `attempts.guard` prima di `authorize`: una delega negata non apre `active.json`.
- `PREMESSA` è un metadato di INPUT come gli altri, quindi il duplicato è già rifiutato.
- Aggiunte due asserzioni (messaggio esatto del duplicato, chiusura di una recinzione con rientro e linguaggio) per i mutanti 49f671a76c25 e 83ab8eb0aa9a, ora eliminati.

## Verifiche

- Test mirati: attempts-hook, attempts, routing, policy, isolation-notice, claude-md-corto e regole-sviluppo superati.
- Crapper, funzioni modificate: `validate` 8,0 e `inputMetadata` 7,0, sotto 10.
- Mutator, funzioni modificate: `validate` 4 su 4, `inputMetadata` 6 su 6.
- Il mutator ha ripetuto tutto il file: 54 eliminati, 36 sopravvissuti e 64 non coperti dal solo test nuovo. I sopravvissuti e i non coperti stanno tutti in funzioni che questa fase non modifica, coperte da routing.test.cjs, che non gira nella copia del mutator. Restano per il giro completo finale.
- Suite completa: non eseguita qui, la esegue la CI della PR.
- `delivery.cjs check` non disponibile: gli hook del kit non sono attivi nel container.

## Dryer

- d7b75022243a (con tests/policy.test.cjs) e 4aaf22d4237a (con tests/rtk-allow.test.cjs): gli helper `temporary` e `write` di cinque righe si ripetono. Ogni file di test resta autonomo e i test esistenti non si toccano in questa fase.

Dryer: 2 coppie toccate, 2 motivate, 100 non toccate, log 04e10408d7e5
