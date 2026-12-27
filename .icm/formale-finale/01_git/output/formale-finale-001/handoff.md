# Handoff 01_git (formale-finale-001)

## Esito
Completata. `git rev-parse` che si chiude con errore senza scrivere un motivo viene ripetuto una sola volta. Un errore con messaggio resta immediato e i comandi che scrivono non si ripetono mai.

## Criteri coperti
- `tests/git-read.test.cjs`: muto poi riuscito, muto due volte, altri comandi, processo non avviato o interrotto, motivo presente, comando riuscito; consegna, stato e registro budget.
- `tests/mutants-deliv.test.cjs`: applicazione isolata con Git muto una e due volte, assente, non avviato, in errore.

## Log azioni e motivi
- Tre casi nella CI Windows (PR 9 e due nella PR 12), mai su Ubuntu. La causa esterna non è nota: la ripetizione cura il sintomo, e un doppio fallimento resta rosso con comando e stato.
- `gitRead` sta in due file: i moduli di isolamento vivono fuori dal progetto e non possono dipendere da file che un worker può modificare.
- Cambia `isolated-delivery.cjs`: chi usa l'isolamento deve ripetere `caronte isolate enable` per aggiornare l'impronta.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `a3e9b86f9fc1`: chi chiama controlla solo che lo stato non sia zero.
- `1c13dd056bc3`: con un errore il contenuto non viene letto.
- `22f4c75bff33`: windowsHide riguarda solo la finestra su Windows.
- `8760988a1ac1`: chi chiama controlla solo che lo stato non sia zero.
- `d784e01eba55`: con un errore il contenuto non viene letto.
- `910c1a207b0a`: windowsHide riguarda solo la finestra su Windows.
- `06f5973d8db9`: windowsHide riguarda solo la finestra su Windows.
- `e192bb735650`: windowsHide riguarda solo la finestra su Windows.

## Dryer: coppie toccate
- `c6d0bea6b6a6`: stessa regola in due moduli che non possono dipendere l'uno dall'altro.

Dryer: 1 coppie toccate, 1 motivate, 134 non toccate, log 00cb1e3e858d
