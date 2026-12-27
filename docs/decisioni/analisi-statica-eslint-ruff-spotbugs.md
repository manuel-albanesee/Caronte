---
id: dec-20261227-analisi-statica
type: Decision
description: Analisi statica locale a versione fissata: ESLint con sonarjs, Ruff, SpotBugs, senza server SonarQube
status: attiva
revision: 1
validFrom: 2026-12-27
validTo:
supersedes:
sourceRef: conversazione con utente, 27/12/2026; issue 38
---

## Decisione

Analisi statica locale a versione fissata: ESLint con eslint-plugin-sonarjs per JavaScript e TypeScript, Ruff per Python, SpotBugs per Java. Nessun server SonarQube. Le regole su complessità e duplicati sono spente, perché le coprono crapper e dryer. Prima solo avvisi, misurati su Caronte; poi blocco sul codice modificato.

L'analisi gira anche su tutto il codice: i problemi già presenti vanno in un elenco e poi si segnalano solo i nuovi. Caronte informa l'utente e chiede di lanciare un comando apposito per correggerli; altrimenti si correggono quando uno sviluppo tocca quei file.

## Motivo (documentato)

Si vuole vedere solo ciò che i nuovi sviluppi introducono.

## Conseguenze

Si sviluppa dopo TypeScript. La scansione iniziale dei progetti già avviati si studia nella issue 38.
