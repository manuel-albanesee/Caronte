# Handoff 01_prefisso

## Esito
Un prompt che inizia con `<agent-message from="` non cambia più lo stato dell'autopilota. Criteri C1-C6 soddisfatti, con la deviazione indicata sotto.

## Azioni e motivi
- `autopilot.cjs`: terza voce in `NON_HUMAN_PREFIXES`. Motivo: nella prima prova reale il rapporto di un subagent aveva messo in pausa la catena del benchmark. Nessuna funzione nuova o modificata.
- Test: rapporto con stati `on` e `waiting`, anche con comandi al suo interno; controprove con prompt umani simili; il prefisso non vale come approvazione.
- Guida: prefissi noti aggiornati da due a tre.

## Prove dell'orchestratore
- 191 mutanti su 191 uccisi in `autopilot.cjs`; ricevuta di qualità valida.
- Suite completa: 1484 test, 1474 passati, 0 falliti, 10 saltati.

## Limiti
- Deviazione da C2: il test dell'hook chiama `run()` nello stesso processo, non un processo figlio. L'avvio come processo figlio è stato provato a mano dall'orchestratore.
- Chi scrive a mano un messaggio con quel prefisso non mette in pausa l'autopilota.
- La ricevuta di `.icm/autopilota/04_modulo` decade perché `autopilot.cjs` è cambiato: atteso, quel run è concluso.

## Ripresa
Nessun passo aperto. L'utente deve ripetere l'approvazione della catena del benchmark.
