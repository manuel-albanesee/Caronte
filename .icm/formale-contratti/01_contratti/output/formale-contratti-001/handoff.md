# Handoff 01_contratti (formale-contratti-001)

## Esito
Completata. Nuovi moduli in `.claude/routing/formal/`: configurazione (`config.cjs`), decisioni pure (`contracts.cjs`), registro delle divergenze (`audit.cjs`) e diagnosi (`doctor.cjs`). Nuovo comando `caronte formal doctor [--json]`. Nessun hook li usa ancora: il comportamento attuale non cambia.

## Criteri coperti
- F02 T02: una policy host non valida lascia i valori predefiniti e lo dice; identità mancante o vuota è negata.
- F09 T01: una regola nuova può solo negare di più, mai trasformare un diniego in un permesso.
- Unione host e progetto: vince sempre il valore più restrittivo; un valore locale più largo viene ignorato e segnalato.
- `planner` ammette solo `required`: TLA+ e Z3 non si possono spegnere.

## Log azioni e motivi
- Lettore JSON rigoroso (chiavi doppie, profondità, dimensione): una chiave ripetuta farebbe valere in silenzio l'ultima.
- Modalità iniziale `observe`: i controlli nuovi si osservano prima di bloccare.
- Il registro delle divergenze non contiene contenuti né percorsi, solo codici e un riferimento cifrato alla sessione.
- `doctor` non avvia strumenti e non scrive nulla.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator e duplicazioni
- Nessun mutante sopravvissuto o non coperto.
- `08b76eec4c0b`: `tests/formal-doctor.test.cjs` 18-22 e `tests/kit-extra-assets.test.cjs` 19-23. Motivata: è l'aiuto di tre righe che crea una cartella temporanea e la cancella a fine test. Le due suite sono indipendenti.

Dryer: 1 coppie toccate, 1 motivate, 112 non toccate, log 7fe1e1ebd715
