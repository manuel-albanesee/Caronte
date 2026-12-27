# Misura del riuso su Caronte

## Che cosa si è misurato

Si è misurato se dare al worker i risultati di `tools/ptc-local/reuse-search.cjs` riduce il codice duplicato. Sono tre lavori piccoli: A storico delle esecuzioni in JSON, B indice delle decisioni, C stato dei file.

## Come

- Stesso profilo (implementazione-sonnet) e stesso commit di main (`8349833`).
- Ogni lavoro è fatto due volte: senza ricerca e con i risultati di `reuse-search.cjs` nel brief.
- I test di accettazione sono scritti prima, uguali per le due versioni. Il worker non li vede.
- È stata fatta una sola esecuzione per caso. Il risultato è quindi un'indicazione, non una prova.

## Risultati

| Lavoro | Versione | Test di accettazione | Righe di codice | Copie di funzioni gia' presenti | Token del worker | Secondi |
|---|---|---|---|---|---|---|
| A storico in JSON | senza | 4/4 | 31 | 1 (scrittura atomica) | 16519 | 12 |
| A storico in JSON | con | 4/4 | 29 | 1 (scelta motivata) | 22342 | 21 |
| B indice decisioni | senza | 3/3 | 34 | 1 (front matter) | 17399 | 14 |
| B indice decisioni | con | 3/3 | 22 | 0 | 19936 | 17 |
| C stato dei file | senza | 4/4 | 61 | 2 (ambiente Git, percorso interno) | 17371 | 19 |
| C stato dei file | con | 4/4 | 32 | 0 | 22826 | 20 |
| Totale | senza | 11/11 | 126 | 4 | 51289 | 46 |
| Totale | con | 11/11 | 83 | 1 | 65104 | 58 |

## Come leggerli

- Le copie di funzioni già presenti scendono da 4 a 1.
- Il codice scritto cala di circa un terzo (126 righe contro 83).
- La qualità ai test è la stessa: 11/11 in entrambi i casi.
- Il worker usa il 27% di token in più (65104 contro 51289), perché legge i risultati e il codice da riusare.
- Con una sola esecuzione per caso, queste differenze possono essere dovute al caso.

## Non misurato

Il costo a valle: test, crapper, mutator, revisione e manutenzione. Dovrebbe scendere con meno codice, ma non è stato verificato.
