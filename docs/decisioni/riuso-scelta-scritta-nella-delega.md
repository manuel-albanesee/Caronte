---
id: dec-20261227-riuso-scelta-scritta
type: Decision
description: Ogni delega di scrittura dichiara RIUSO; il validatore controlla solo forma, file e simbolo
status: attiva
revision: 1
validFrom: 2026-12-27
validTo:
supersedes: dec-20261226-riuso-suggerimento
sourceRef: proposta sulla Software Factory approvata dall'utente, 26/12/2026
---

## Decisione

Ogni delega di scrittura dichiara in INPUT il metadato `RIUSO:`, con uno o più componenti `<percorso>#<simbolo>` oppure con `nessuno: <motivo>`. Il validatore controlla solo forma, esistenza del file e simbolo. Non valuta la scelta e non avvia la ricerca. `nessuno: <motivo>` è sempre accettato.

## Motivo (documentato)

Un suggerimento che nessuno deve leggere viene ignorato. Chiedere una scelta scritta costringe chi delega a guardare cosa esiste già, senza obbligarlo a riusare: forzare il riuso legherebbe parti che devono restare separate. La scelta vale anche in positivo, perché `nessuno` con un motivo è sempre ammesso.

## Conseguenze

Una delega di scrittura senza RIUSO, o con RIUSO malformato, è negata. Per correzioni meccaniche, test e documenti basta `RIUSO: nessuno: nessuna funzione nuova`. Il rischio è il rito vuoto, soprattutto nei progetti non JavaScript: se succede si passa a un avviso con una nuova decisione.
