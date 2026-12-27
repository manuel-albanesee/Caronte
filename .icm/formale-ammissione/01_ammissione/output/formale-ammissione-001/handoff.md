# Handoff 01_ammissione (formale-ammissione-001)

## Esito
Completata. La delega e il debito di qualità cambiano insieme oppure non cambiano: un diniego non lascia più debiti orfani o trasferimenti consumati.

## Criteri coperti
- F02 e F11 T25: diniego dopo la valutazione, delega già attiva, due rimedi sullo stesso debito.
- F02, F08 e F11 T32: arresto prima e dopo la nascita della delega, intenzione illeggibile.
- F01: un file temporaneo occupato su Windows non lascia preso il lock della delega.

## Log azioni e motivi
- La valutazione non scrive nulla; gli effetti nascono sotto il lock della delega.
- Dopo un arresto gli effetti si completano solo se la delega esiste, altrimenti si annullano.
- I messaggi di diniego esistenti non cambiano.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.
- La CI Windows della PR 10 ha fallito una volta «50 giri a due processi», senza messaggio nel log. Causa probabile, non dimostrata: se la rimozione del temporaneo dava errore dopo la presa del lock, il lock restava preso. Ora si riprova e il file rimasto non blocca nulla.

## Mutator: sopravvissuti equivalenti
- `18e6617ccebf`: un millisecondo di differenza sulla scadenza dell'attesa.
- `1a1814d6641b`: la funzione restituisce undefined oppure una lista.
- `5c04bd9d7cf5`: force conta solo se il file manca, e qui esiste.
- `b17464f0e738`: windowsHide riguarda solo la finestra su Windows.
- `b7d458ec2b25`: windowsHide riguarda solo la finestra su Windows.

Dryer: 0 coppie toccate, 0 motivate, 129 non toccate, log 746ee0e287e2
