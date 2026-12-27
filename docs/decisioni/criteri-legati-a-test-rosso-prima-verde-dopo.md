---
id: dec-20261227-criteri-test-rosso-verde
type: Decision
description: I criteri di accettazione si legano a test del piano; Caronte calcola la prova rosso prima e verde dopo
status: attiva
revision: 1
validFrom: 2026-12-27
validTo:
supersedes:
sourceRef: conversazione con utente, 26/12/2026; .icm/criteri-test/input/decisione.md
---

## Decisione
Un criterio del piano può nominare test già presenti nel piano (`tests`, `expect`) oppure dichiarare `untestable` con il motivo. Per i criteri legati `check` esegue una volta i test su una copia temporanea con i file del piano alla baseline. `red-green` richiede rosso alla baseline e verde dopo; `green-green` verde in entrambi; `green` solo verde, per dotnet, maven e gradle. Lo stato lo calcola Caronte. Il resoconto del worker resta come `workerClaim`.

## Motivo (documentato)
Manuel ha approvato la priorità «criterio-test-prova rosso/verde» il 26/12/2026. La forma tecnica è stata scelta da Caronte il 27/12/2026. Un test che non è mai stato rosso non dimostra nulla, e il resoconto del worker non è una prova.

## Conseguenze
- Un test già verde alla baseline lascia il criterio non soddisfatto e `review` dà `blocked`.
- Con pip -e o workspace npm la copia può caricare il codice attuale. Con `red-green` il criterio risulta non soddisfatto, mai accettato per errore; con `green-green` la prova alla baseline non è affidabile in quei progetti.
- Dotnet, maven e gradle sono rimandati: solo `expect: green`.
- Limite di tempo totale 600 s (`CARONTE_RED_BUDGET_MS`).
