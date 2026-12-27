# Handoff 02_confronto: analisi-statica-blocco-001

## Criteri di accettazione

- Casi 1-3, 13, 17-20 nei test di lint-compare. Esito: verificato, test verdi.
- `check` esce con 0, 1, 2 o 3 come da decisione e non scrive mai l'elenco. Esito: verificato, test verdi.
- Le cinque eccezioni corrispondono a voci dell'elenco e hanno un motivo vero. Esito: verificato.

## Azioni e motivi

- Aggiunto: `lint-compare.cjs`, che divide i problemi in nuovi, vecchi, corretti ed eccezioni. Motivo: il confronto è con la versione base, non con l'elenco, quindi non dipende da quanto l'elenco è aggiornato.
- Aggiunto: `check --base --json`, `expected`, `old` in lint.cjs. Motivo: li usano la ricevuta e il coordinatore, senza require tra cartelle.
- Aggiunto: `RULES_SINCE`, bloccata da un test insieme all'impronta delle regole. Motivo: una ricevuta chiusa con le regole di allora resta valida.
- Aggiunto: `eslint-exceptions.json` e la riga in .gitignore.

## Duplicazioni motivate

- 1c5848dabd8b, b68cef944b99, 584351f00fd5, 47f648adfcd1: aiuto `put` di quattro righe, uguale in altri test; ogni file di test si legge da solo.

Dryer: 4 coppie toccate, 4 motivate, 130 non toccate, log b1ea759d4beb
