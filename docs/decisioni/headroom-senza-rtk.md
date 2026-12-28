---
id: dec-20261228-headroom-senza-rtk
type: Decision
description: RTK non è più un componente di Caronte, resta solo Headroom
status: attiva
revision: 1
validFrom: 2026-12-28
validTo:
supersedes:
sourceRef: conversazione con utente, 28/12/2026
---

## Decisione

RTK esce da Caronte. L'output degli strumenti lo comprime il proxy di Headroom. Installazione e `caronte update` tolgono l'hook RTK autonomo (`rtk hook claude`) dai settings utente e di progetto; l'hook di Caronte su Bash esegue solo GateGuard.

## Motivo (documentato)

Un hook RTK autonomo nei settings utente fermava `caronte install-project` («Sequenza GateGuard → RTK impossibile»). Headroom ha reso RTK facoltativo nella 0.33.0 e l'ha tolto nella 0.34.0 (issue 2677). Il kit installa Headroom 0.46.0 se manca.

## Alternative scartate

- Tenere RTK come servizio esterno: due compressori sullo stesso output e hook in conflitto.
- Fermarsi e chiedere di togliere l'hook a mano.
- Disinstallare il binario RTK: è dell'utente.

## Conseguenze

Copia `.bak` accanto ai settings utente; un hook che fa anche altro resta ed è segnalato; se Headroom manca l'hook utente resta. Regole di permesso da 20 a 9. Il file `gateguard-rtk.cjs` tiene il nome per compatibilità. Il riepilogo JSON ha `gateGuard` e `rtkHooks`.
