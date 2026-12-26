---
id: dec-20261226-ordine-linguaggi
type: Decision
description: Controllo qualità esteso nell'ordine JavaScript, TypeScript, Python, Java; C e C++ dopo
status: attiva
revision: 1
validFrom: 2026-12-26
validTo:
supersedes:
sourceRef: conversazione con utente, 26/12/2026; issue 29
---

## Decisione

Il controllo qualità si estende nell'ordine JavaScript, TypeScript, Python, Java. C e C++ vengono dopo (issue 29). L'estensione aspetta TLA+ e Z3.

## Motivo (documentato)

Si vuole usare TLA+ e Z3 per implementarla, così si prova come aiutano la qualità del codice; per C e C++ va ancora capito come integrarli.

## Conseguenze

Nessun linguaggio nuovo prima di TLA+ e Z3. Java arriva per ultimo; C e C++ restano nella issue 29.
