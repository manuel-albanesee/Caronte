# Handoff 01_registro (formale-budget-001)

## Esito
Completata. Registro delle prenotazioni di token per sessione, condiviso tra i worktree, scritto in modo atomico. In questa fase nessuno lo usa ancora.

## Criteri coperti
- F07 T17: 25 richieste in gara, stessa richiesta ripetuta, limite abbassato, consumo oltre quota, compattazione, registro illeggibile.

## Log azioni e motivi
- `state.cjs` esporta `writeAtomic` dalla PR 13: qui il file non cambia.
- Il tempo scaduto non libera una quota: diventa incerta.
- Il registro contiene solo impronte e numeri.
- `budget-model.test.cjs` confronta le transizioni con un modello indipendente.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `314c1f93bce3`: il consumo manca o è un numero, zero compreso: stesso totale.
- `64e39d5a0a7e`: windowsHide riguarda solo la finestra su Windows.
- `f0228964b358`: il valore è un identificativo non vuoto oppure manca.
- `b0438f68d98e`: un millisecondo di differenza sulla scadenza dei registri.
- `aa1c5a9bfaa7`: force conta solo se il file è già sparito.
- `ccd022b4829b`: il valore è un oggetto oppure null.
- `b3354d58f13d`: il valore è un oggetto oppure null.
- `64de4704e679`: il valore è un oggetto oppure null.

## Dryer: coppie toccate
- `73b9eca4c219`: aiuto di test di poche righe per eseguire git, in suite indipendenti.
- `c43674ee4e59`: aiuto di test di poche righe per eseguire git, in suite indipendenti.

Dryer: 2 coppie toccate, 2 motivate, 132 non toccate, log 1abb177fa8d9
