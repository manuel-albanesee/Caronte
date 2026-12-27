# Handoff 02_integrazione (formale-budget-001)

## Esito
Completata. Deleghe, fine dei worker e continuazioni dell'autopilota passano dal registro del budget. Nuovo comando `caronte formal budget [--json]`. R6 è corretto.

## Criteri coperti
- F07 T17 e T29: quota negata prima della delega, delega rifiutata che libera la quota, esito incerto che la trattiene, consumo misurato una sola volta, transcript incompleto.
- F10 T29: continuazione prenotata prima di essere emessa.

## Log azioni e motivi
- `report` è il valore iniziale: registra e avvisa, non nega.
- La prova Lean della PR 20 ha trovato un errore qui: quando un consumo passava alla sua prenotazione, la sospensione cadeva anche se altri consumi tenevano il totale oltre il limite. Corretto, con un test.
- Nessun tetto reale del provider: il limite vale per le prenotazioni di Caronte.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `f696a1384375`: con valore zero il risultato è zero in entrambi i casi.
- `40f1d11a8a37`: con valore zero il risultato è zero in entrambi i casi.
- `cfdb1a518909`: una riga null genera un errore già trattato come riga non valida.
- `67ab04c640e7`: un buffer vuoto o di un byte non contiene righe.
- `69c18694574b`: il permesso è un oggetto oppure null.
- `ea3111279f85`: la chiusura ricalcola subito i duplicati.
- `6a36ac9255e2`: il messaggio di errore non è mai vuoto.
- `459fa49dd34d`: il valore è un oggetto oppure null.
- `a145daa10cdb`: il valore è un oggetto oppure null.
- `0a434fb31301`: evento e radice mancano insieme e un errore di telemetria è ignorato.
- `e79861d7951e`: l'argomento manca o è una stringa; quella vuota non è un comando.

Dryer: 0 coppie toccate, 0 motivate, 148 non toccate, log e36f4ef6657c
