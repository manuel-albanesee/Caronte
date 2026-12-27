# Handoff 03_scansione: analisi-statica-001

## Criteri di accettazione

- `node --test tests/lint.test.cjs` e i test delle fasi 01 e 02: verdi. Esito: verificato.
- Scansione vera di tutto il repository eseguita. Esito: verificato; i numeri vanno nelle misure della fase 04.

## Azioni e motivi

- Aggiunto: `lint.cjs` con impronta, elenco dei file, esecuzione protetta, scansione completa e confronto con l'elenco. Motivo: distinguere i problemi già presenti da quelli nuovi.
- L'impronta non usa il numero di riga. Motivo: aggiungere righe sopra un problema non deve farlo sembrare nuovo.
- Strumento mancante, timeout o uscita non valida danno «non eseguito», mai un esito positivo.

## Mutanti equivalenti

- 34e8326bebd9: `column: 1` nella voce di un file non leggibile (`readFiles`). La colonna serve solo a ordinare problemi sulla stessa riga dello stesso file, e un file non leggibile ha una voce sola.

Dryer: 0 coppie toccate, 0 motivate, 126 non toccate, log 7d1395ba0984
