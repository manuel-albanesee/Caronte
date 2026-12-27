---
id: dec-20261227-requisiti-versione-digest
type: Decision
description: I requisiti stanno in file Markdown in docs/requisiti con un digest per criterio; l'accettazione scade quando cambia il testo
status: attiva
revision: 1
validFrom: 2026-12-27
validTo:
supersedes:
sourceRef: .icm/requisiti-versione/input/decisione.md
---

## Decisione
Un file Markdown per funzionalità in `docs/requisiti/`, con criteri a riga singola e sezione `## Accettazioni` nello stesso file. Ogni accettazione ha il digest del testo del criterio e scade appena il testo cambia. Il modulo `.claude/routing/requirements.cjs` offre `status` e `accept`; il piano può avere `requirement` e Caronte salva `requirementRef`. `accept` non scrive: stampa le righe da incollare.

## Motivo (documentato)
Il digest rileva un criterio cambiato dopo l'accettazione, cosa che la sola revision non garantisce. Un file Markdown si legge, si confronta in Git e non richiede database. Il modello TLA+ `RequirementAcceptance` ha generato 43606 stati (8127 distinti) senza trovare errori e ha violato i due mutanti. Z3 non è usato: la tabella dello stato è piccola e la copre un test esaustivo.

## Conseguenze
- L'accettazione non è firmata: rileva l'incoerenza, non la frode.
- Fuori scope: factory, estrazione, firme, database, scheduler, campi strutturati, citazione obbligatoria, scadenza al cambio del test, scrittura diretta, interruttori.
- Un ID tolto resta con `(ritirato)` e non si riusa.
