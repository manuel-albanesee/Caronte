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
- La fase 02 ha esteso `budget.cjs`: la ricevuta è rifatta sul contenuto finale, con anche `budget-integration.test.cjs`.

## Mutator: sopravvissuti equivalenti
- `ea3111279f85`: la chiusura ricalcola subito i duplicati.
- `bbf04a4f97dc`: il consumo manca o è un numero, zero compreso: stesso totale.
- `3ada259dceed`: windowsHide riguarda solo la finestra su Windows.
- `c5657a6ab9ba`: il valore è un identificativo non vuoto oppure manca.
- `962c837d4762`: un millisecondo di differenza sulla scadenza dei registri.
- `72eb810966cc`: force conta solo se il file è già sparito.
- `6a36ac9255e2`: il messaggio di errore non è mai vuoto.
- `ce12f665e7e3`: il valore è un oggetto oppure null.
- `459fa49dd34d`: il valore è un oggetto oppure null.
- `a145daa10cdb`: il valore è un oggetto oppure null.

## Dryer: coppie toccate
- `73b9eca4c219`: aiuto di test di poche righe per eseguire git, in suite indipendenti.
- `c43674ee4e59`: aiuto di test di poche righe per eseguire git, in suite indipendenti.

Dryer: 2 coppie toccate, 2 motivate, 132 non toccate, log dc6c53eea1f3
