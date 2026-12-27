# Handoff 01_autopilota (formale-autopilota-001)

## Esito
Completata. R7 è corretto: uno stop vince sempre, anche se arriva mentre l'autopilota sta decidendo. Ogni scrittura dello stato controlla revisione e fermate lette in precedenza.

## Criteri coperti
- F10 T27: policy, worktree, impronta o transcript diversi annullano l'approvazione.
- F10 T28: stop a ogni lettura, evento ripetuto, prompt umano durante la decisione.
- F10 T29: scadenza e limiti.
- F10 T32: stato vecchio, occupato, errore interno, arresto durante la scrittura.

## Log azioni e motivi
- Uno stato della versione precedente non autorizza più nulla: serve una nuova approvazione.
- I file non tracciati sono elencati per nome nel rifiuto, al massimo cinque.
- Un errore interno mette in pausa e non continua.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `6a7b57e0d9f8`: windowsHide riguarda solo la finestra su Windows.

## Dryer: coppie toccate
- `db163d921c69`: aiuto di test per creare un repository, in due suite indipendenti.
- `680382e63574`: aiuto di test per creare un manifest, in due suite indipendenti.
- `ffb4fcf95f8e`: preparazione di un run di prova, in due suite indipendenti.

Dryer: 3 coppie toccate, 3 motivate, 129 non toccate, log 06ce63ec1cd2
