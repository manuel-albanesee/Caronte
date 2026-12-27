---
id: dec-20261226-prova-lean-budget
type: Decision
description: La prova del registro budget è in Lean 4 senza librerie, verificata in CI e mai chiesta all'utente
status: attiva
revision: 1
validFrom: 2026-12-26
validTo:
supersedes:
sourceRef: PR 20 della verifica formale, .icm/formale-lean/input/decisione.md
---

## Decisione

Il registro del budget ha una prova in Lean 4, solo con il nucleo del linguaggio. La versione è fissata. Il modello stampa vettori che un test ripete sul codice. Lean serve solo alla CI di Caronte.

## Motivo (documentato)

TLA+ e Z3 controllano casi limitati; l'induzione copre sequenze di qualunque lunghezza. Senza librerie esterne la prova si compila in pochi secondi. Rocq è stato scartato per non avere due strumenti con lo stesso scopo.

## Conseguenze

Chi cambia una transizione del budget aggiorna anche il modello e i vettori. La prova riguarda il modello: il legame con il codice sono i vettori, non una traduzione automatica.
