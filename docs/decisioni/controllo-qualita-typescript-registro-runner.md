---
id: dec-20261226-qualita-typescript
type: Decision
description: Controllo qualità per TypeScript con registro dei runner condiviso (node, vitest, jest), scelta dei test prudente e tipi con il tsc del progetto
status: attiva
revision: 1
validFrom: 2026-12-26
validTo:
supersedes:
sourceRef: .icm/qualita-typescript/input/decisione.md
---

## Decisione

Un registro dei runner condiviso (node, vitest, jest), fatto di dati e funzioni pure, usato da ub-quality, bail-runner e quality-receipt. La scelta dei test per il mutator è prudente: si seguono tutti i candidati e ogni caso non provabile tiene il test. I tipi si controllano con il `tsc` del progetto e bloccano solo gli errori nei file del piano. I modelli formali (TLA+ e Z3) hanno una suite propria. Python e Java saranno nuove voci del registro.

## Motivo (documentato)

Vedi `.icm/qualita-typescript/input/decisione.md`.

## Conseguenze

Il percorso leggero e la chiusura del debito leggono i test di tutti e tre i runner; un piano con runner diversi è negato. vitest, jest, il plugin di copertura e typescript restano dipendenze del progetto: Caronte non li installa.
