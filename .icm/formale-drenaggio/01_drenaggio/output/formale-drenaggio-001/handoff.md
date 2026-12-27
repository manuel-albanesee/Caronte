# Handoff 01_drenaggio (formale-drenaggio-001)

## Esito
Completata. Alla chiusura di una delega le operazioni ancora in corso vengono attese, poi fermate; se la fine non si può dimostrare la delega resta sospesa. Il comando dei test gira sotto `supervise.cjs`, che chiude anche i processi figli.

## Criteri coperti
- F08 T07: attesa con test pendente e nipote vivo, esito tardivo, scadenza con arresto, cessazione non provata, rilascio con avviso in osservazione.
- F03 T08: flussi alternativi `file:stream`, junction, link sostituito dopo il permesso.
- F03 T09: adapter tolto dopo l'ammissione o capacità non dimostrata: negato, nessuna esecuzione sull'host.
- F02 T20: una chiusura iniziata sopravvive al riavvio.

## Log azioni e motivi
- In osservazione la chiusura non aspetta e riporta le operazioni aperte: il comportamento attuale non cambia.
- Su Windows la fine dell'albero dei processi risulta «non provata»: nessuna prova affidabile è disponibile.
- La registrazione dei processi con pid è qui, spostata dalla PR 8.
- `drain.test.cjs` aspetta che il journal sia confermato, perché sotto carico il test leggeva uno stato intermedio.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `f6de539356c0`: il valore è assente oppure un oggetto non vuoto in senso booleano, quindi i due operatori coincidono.
- `a237a5a05c6f`: il valore è assente oppure un oggetto non vuoto in senso booleano, quindi i due operatori coincidono.
- `e73e8c319548`: differenza di un millisecondo sulla scadenza.
- `aa8cd6cccda3`: il file o la cartella esiste sempre in quel punto, quindi l'opzione non cambia nulla.
- `31c47d8aa6f0`: il valore è una lista o undefined, quindi i due operatori coincidono.
- `75b0713497a8`: nasconde soltanto la finestra su Windows.
- `05cb0d1d7265`: stdout è sempre una stringa con la codifica utf8.
- `fa9c659b79d8`: nasconde soltanto la finestra su Windows.
- `e103c57967e6`: il file o la cartella esiste sempre in quel punto, quindi l'opzione non cambia nulla.
- `12d992d5f19c`: nasconde soltanto la finestra su Windows.
- `6247dbd2847c`: differenza di un millisecondo sulla scadenza.

## Dryer: coppie toccate
- `4be6c5733a66`: aiuto di poche righe per i test, in suite indipendenti.
- `cabad4b5d728`: aiuto di poche righe per i test, in suite indipendenti.
- `e65016be46b0`: aiuto di poche righe per i test, in suite indipendenti.
- `6a9297006f68`: aiuto di poche righe per i test, in suite indipendenti.
- `fbdbe5145c81`: aiuto di poche righe per i test, in suite indipendenti.
- `d969ba0f0e64`: aiuto di poche righe per i test, in suite indipendenti.

Dryer: 6 coppie toccate, 6 motivate, 115 non toccate, log 6bd94253a7f7
