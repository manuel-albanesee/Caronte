# Handoff 02_ricerca

Dryer: 3 coppie toccate, 3 motivate, 109 non toccate, log 1b178dbb2e96

- 9a50c754b886 (`fail`) e 18e6381e73c5 (`main`): stesso schema di uscita di reuse-search.cjs, che il punto 1 della decisione vieta di modificare; dichiarate al punto 3.
- c173260dc081 (`hasAny`, 4 righe): reuse-search.cjs non la esporta; dichiarata al punto 3.

## Log

- Azione: aggiunte indexDecision, addSynonyms, scoreDecision, selectKept, replacementOf, searchDecisions, formatText, formatJson. Motivo: punti 2, 3 e 4.
- Azione: i file non validi sono esclusi e contati; i soli problemi di collegamento non escludono. Motivo: il testo resta leggibile.
- Azione: caratteri di controllo sostituiti da spazi, sourceRef e description tagliati a 160 caratteri nel testo. Motivo: il contenuto dei file non deve alterare la forma dell'uscita.
- Azione: con `--json` senza risultati l'uscita resta JSON, uscita 1. Motivo: chi legge il JSON non deve gestire due formati.
- Azione: semplificati ordinamento e soglia, aggiunti test di confine. Motivo: 14 mutanti sopravvissuti al primo giro.

## Verifica

- `node --test tests/decision-search.test.cjs`: 60 test, 59 superati, 1 saltato (file senza permessi: il container gira come root), 0 falliti.
- crapper: massimo 8,0. mutator: 201 mutanti su 202 uccisi; il restante (`before`, `<` in `<=`) è equivalente perché la funzione riceve solo valori diversi.
- Suite completa: non eseguita (la esegue la CI).
- Ricevuta rifatta sul modulo finale: le fasi 01, 02 e 03 condividono lo stesso file. Mutator 201 su 202, il restante è equivalente.
