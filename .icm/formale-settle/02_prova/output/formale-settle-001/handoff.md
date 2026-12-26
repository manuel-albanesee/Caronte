# Handoff 02_prova (formale-settle-001)

## Esito
Completata. `settle` chiude un debito di rimedio ICM solo con una vera prova di qualità: riesegue `quality-receipt check` sulla fase e salva un settled v2. R3a e R3b sono `corretti` in findings.json; CONSEGNA.md è aggiornato.

## Criteri coperti
- R3a / F11 T23: un verify che stampa il testo del controllo ed esce 0 non basta; con `qr.check` reale settle rifiuta.
- F11 T24: base diversa o assente, fase assente dal manifest, file del debito fuori dagli output o da quality.json, test del piano passati al check, policy.json assente (prova incompleta, messaggio `settle <x>: prova incompleta (campo artifacts.policy mancante o di tipo errato); il debito resta aperto.`, settled.json assente), artefatti cambiati dopo il settle.
- F11 T26: rimedio leggero chiuso con close e ricevuta reale; rimedio ICM chiuso con settle e prova v2 completa.
- previous-files.json: sidebarHashes con l'hash precedente di CONSEGNA.md (c7d4896a...316f3fe).

## Log azioni e motivi
- settle riesegue `quality-receipt check` sulla fase (`_deps.check = qr.check`, sostituibile solo dai test): la ricevuta registrata da sola non prova la qualità.
- Prova v2 legata a scope, tentativo (hash di transferred.json e `at` della ricevuta ICM), artefatti (quality, review, ricevuta ICM) e policy.json: un cambio di uno di questi la invalida.
- Le chiusure v1 restano storiche e non vengono rivalutate.
- `proofCurrent` è solo diagnostico: `status` segnala il cambiamento ma non riapre il debito.
- Rimossa la via CHECK_MARK/receiptOf.
- Fixture dei test: qualityOut crea anche policy.json, perché settle lo lega alla prova; tolta la costante ROW inutilizzata.
- CONSEGNA.md aggiornato con il punto sul debito.

Dryer: DA_COMPILARE
