# Handoff 01_stamp (formale-stamp-001)

## Esito
Completata. R5 è corretto: la ricevuta di una fase vale solo se input, contratto, output, file della verifica e regole sono quelli del momento del check. Una modifica si propaga alle fasi che dipendono da lei.

## Criteri coperti
- F05 T13: modifica di ogni elemento, fase indipendente che resta valida, regole dichiarate o intera policy, ricevute v1, regole non valide.

## Log azioni e motivi
- Le ricevute vecchie restano leggibili con un avviso; in enforce vanno rifatte. I run chiusi non vengono riscritti.
- `loadRun` è diviso in tabelle di controlli, e `check` in due funzioni: stesse regole e stessi messaggi, funzioni più semplici.
- Aggiunto un test per valori di regola falsi, zero o vuoti: prima due valori diversi potevano sembrare uguali a un lettore del codice, ora è provato che non lo sono.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `6dbfac584343`: timeoutMs è validato tra 1 e 600000, quindi i due operatori coincidono.
- `6af4a0341e86`: con nome evento vuoto o assente il risultato è lo stesso.

## Dryer: coppie toccate
- `ca5d3739de40`: aiuto di poche righe per cartelle temporanee, in suite indipendenti.
- `e5d74dae4d4f`: aiuto di poche righe per cartelle temporanee, in suite indipendenti.

Dryer: 2 coppie toccate, 2 motivate, 119 non toccate, log 7f2fdbc874a2
