# Handoff 01_motivi (formale-diagnosi-001)

## Esito
Completata. Il gate formale stampa nel log perché un test citato è fallito e quali risultati dei test non sono leggibili. Esiti ed exit code non cambiano.

## Criteri coperti
- Motivo del test fallito: prima riga del messaggio, massimo 300 caratteri, tra parentesi accanto al nome.
- Errori sui risultati dei test: una riga ciascuno, prima della riga finale.

## Log azioni e motivi
- Nella CI Windows il gate è uscito con 1 due volte senza un motivo leggibile: gli errori finivano solo nel rapporto JSON.
- La causa di quei due fallimenti non è ancora dimostrata; con questa modifica il prossimo la mostrerà.

## Mutator: sopravvissuti equivalenti
- Nessuno.

Dryer: 0 coppie toccate, 0 motivate, 119 non toccate, log 8b530f43de3a
