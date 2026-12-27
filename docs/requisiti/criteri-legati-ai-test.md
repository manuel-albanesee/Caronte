---
id: req-20261227-criteri-legati-ai-test
type: Requirement
description: Un criterio del piano può essere legato a test; Caronte calcola la prova rosso prima e verde dopo
status: attivo
revision: 1
validFrom: 2026-12-27
validTo:
supersedes:
sourceRef: docs/decisioni/criteri-legati-a-test-rosso-prima-verde-dopo.md
---

## Criteri
- AC-01: Un criterio del piano può nominare test già presenti nel piano (`tests`, `expect`) oppure dichiarare `untestable` con il motivo.
- AC-02: Con `expect: red-green`, un criterio è soddisfatto solo se i test falliscono alla baseline e passano dopo.
- AC-03: Con `expect: green-green`, un criterio è soddisfatto solo se i test passano alla baseline e dopo.
- AC-04: Un test già verde alla baseline con `red-green` lascia il criterio non soddisfatto e `review` dà `blocked`.
- AC-05: Lo stato dei criteri legati lo calcola Caronte; il resoconto del worker resta come `workerClaim` e non conta.

## Accettazioni
