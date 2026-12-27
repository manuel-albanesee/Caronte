# Misura del riuso su Caronte (27/12/2026)

Tre lavori piccoli, ciascuno svolto due volte dallo stesso profilo (implementazione-sonnet) sullo stesso commit di main (8349833): una volta senza ricerca, una volta con i risultati di reuse-search.cjs nel brief. Test di accettazione scritti prima, uguali per le due versioni, non mostrati al worker. Una sola esecuzione per caso: e' un'indicazione, non una prova.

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

Lettura: meno copie (4 -> 1) e un terzo di codice in meno, stessa qualita' ai test; il worker consuma pero' il 27% di token in piu', perche' legge i risultati e il codice da riusare.
Non misurato: il costo a valle (test, crapper, mutator, revisione, manutenzione), che dovrebbe scendere con meno codice.
