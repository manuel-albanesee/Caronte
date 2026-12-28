# Handoff 01_codice, regole-ask-001

Esito: D1-D8 fatti. Base e992ff9.

## Cosa cambia
- Le 8 regole ask con `*` interno e suffisso `:*` diventano `X*)`: con Claude Code 2.1.358 quelle vecchie non chiedevano mai conferma (prova in input/fatti.md).
- `syncRtkPermissions` toglie le 8 stringhe vecchie dai settings già installati; le regole dell'utente restano.
- `prepareRtk` (export, ora `prepareCheckedRtk`) nomina i file con hook RTK autonomi. Il corpo della vecchia `prepareRtk` è identico alla base.
- `isAutonomousRtkHook` in gateguard-rtk.cjs sostituisce due copie delle espressioni e riconosce anche l'hook che lancia rtk da una variabile.
- `gateRtkStatus` divisa in `coversBash`, `readBashHooks`, `rtkConflictStatus`, `coordinatorStatus`, stessi testi.

## Criteri
- c1, c3 tests/rtk-allow (T1, T3): prima rossi, poi verdi.
- c4, c5 tests/rtk-autonomo (T2, T4-T7 e copertura dei rami): 37 test.
- c2 tests/routing invariato e verde.
- c6 tre impronte in previous-files.json.
- c7 CRAP sotto 10 su tutte le funzioni toccate; mutator light: nessun sopravvissuto non motivato nelle funzioni toccate. I sopravvissuti elencati in funzioni non toccate (`prepareRtk`, `isRtkHook`, `rtkConfigured`, `isComplete`) sono debito precedente, per il giro completo finale.

## Equivalente motivato
- e689d57cc21f, `gateRtkStatus`, `??` in `||`: `status` è una stringa non vuota oppure manca, l'esito è lo stesso.

## Duplicazioni
Le coppie 61f051b7afe3, 645999e9cc3f, 71bc77f5a0d4, 4176a547f3eb, 79f50c8cfe47 riguardano la funzione `temporary` di 4 righe del nuovo test: ogni file di test del repository ha la sua e non esiste un modulo condiviso. Nel codice di produzione è stata tolta una duplicazione (le espressioni RTK in due file).

Dryer: 5 coppie toccate, 5 motivate, 192 non toccate, log 685ec46ef59c

## Log di azioni e motivi
- Primo giro: rifiutate prepareRtk e gateRtkStatus per complessità. Prima diventa invariata con una funzione davanti, la seconda si divide (D8).
- Test dedicato senza install, perché con rtk-allow il mutator non preparava il worker per i file in .claude/hooks.
- Aggiunto D7 dopo l'output di manuel: il primo dei suoi due hook RTK non era riconosciuto.
- Un worker ha esaurito i turni prima di scrivere il file di test: il file è stato scritto con una seconda delega.

## Limiti
- PowerShell: regole corrette secondo la documentazione, non provate.
- Un hook che lancia una variabile senza citare rtk non è riconosciuto.
- Suite completa locale non eseguita (scelta di manuel); la esegue la CI.

## Lint
Nessun problema nuovo. Nove vecchi, tutti in funzioni non toccate (`install` e il corpo di `prepareRtk`), si correggono con /correggi-lint:
- 7f5db1369df70f82: install.cjs:217, ternario annidato.
- 1eb1490db67ba66e, 378c26a7b4ddae08, 46a795fe583a173a, 50f01976c1799aff, 6272cff36e7be0a1, 881aac7002d4d989: rtk-setup.cjs:109, classe con un solo carattere.
- afcb5615b0cdd6a2, 08ea1733498cdc21: rtk-setup.cjs:176 e 178, ternari annidati.
