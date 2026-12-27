---
id: dec-20261227-analisi-statica
type: Decision
description: Analisi statica locale a versione fissata: ESLint con sonarjs, Ruff, SpotBugs, senza server SonarQube
status: attiva
revision: 2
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

Stato della prima PR: c'è lo strumento per JavaScript e TypeScript (`tools/static-analysis/`), l'elenco dei problemi esistenti e gli avvisi in ub-quality, senza blocco. Il blocco sui problemi nuovi, l'avviso all'utente e il comando di correzione arrivano con la prossima PR.

Regole spente dopo la misura su Caronte, perché oltre il 20% di falsi allarmi nei casi letti: `no-unenclosed-multiline-block` (34 casi su 34 voluti), `updated-loop-counter` (4 su 4) e `no-control-regex` (2 su 2, espressioni con caratteri di controllo scritte apposta).
