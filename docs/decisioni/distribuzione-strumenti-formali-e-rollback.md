---
id: dec-20261226-distribuzione-formale-rollback
type: Decision
description: TLA+ e Z3 arrivano con install-project e update; il ripristino dell'installazione rifiuta se qualcosa è cambiato
status: attiva
revision: 1
validFrom: 2026-12-26
validTo:
supersedes:
sourceRef: PR 19 della verifica formale, .icm/formale-distribuzione/input/decisione.md
---

## Decisione

`tools/formal-tools` viene installato nei progetti. TLA+ e Z3 li scaricano solo `caronte install-project` e `caronte update`, mai un hook o l'avvio di una sessione. `caronte rollback` riporta i file del kit a prima dell'ultima installazione e si ferma, senza scrivere, se un file è cambiato o una delega è aperta. Non esiste un'opzione per forzarlo.

## Motivo (documentato)

Il planner del progetto ha bisogno di Z3. Un download durante una sessione sarebbe inatteso. Un ripristino forzato potrebbe cancellare modifiche dell'utente.

## Conseguenze

Un backup di una versione precedente, senza impronte, si ripristina a mano. `formal/` resta fuori dalla distribuzione.
