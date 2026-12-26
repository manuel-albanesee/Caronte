# Handoff 04_modulo (autopilota-001)

## Esito
- `.claude/routing/autopilot.cjs` e `tests/autopilot.test.cjs` (nuovi). 51 test verdi, tutte le funzioni sotto CRAP 10, 191 mutanti uccisi su 191.
- Provato in sola lettura sul transcript reale di questa sessione (9217 record): riconosce la sola delega aperta e l'ultimo prompt umano. `fingerprint` accetta autopilota-001 e bench-kit-001.

## Azioni e motivi
- Scritto da implementazione-sonnet (Sonnet 5.5 medium) in una copia candidata fuori dal repository; portato qui dall'orchestratore dopo la lettura del diff, perché `.claude/routing` contiene file di controllo.
- `human` vale per ogni valore non vuoto e la domanda compare per intero nel messaggio (il piano diceva `=== true`, il disegno chiede di mostrare la domanda). Controllata prima di tentativi, stalli e limiti.
- Deleghe in background riconosciute dal risultato del tool (`toolUseResult.status "async_launched"` o `resumedAgentId`) e non da `run_in_background`: su 26 deleghe reali in background solo 6 avevano l'input a true. Si chiudono con la notifica, in un record user o in un attachment `queued_command`.
- `continuationReason` ha un quarto parametro `manifest`. Interruzione rilevata dal numero di record assistant.

## Punti non verificabili senza sessione
| Punto | Esito | Test | Comportamento sicuro |
|---|---|---|---|
| Blocchi Stop consecutivi | rischio dichiarato | «punto 1» | paused, mai done |
| Esc | rischio dichiarato | «punto 2» | paused al prompt successivo |
| `session_id` alla ripresa | rischio dichiarato | «punto 3» | sessione nuova, nessuno stato |
| Campo `prompt` | verificato su forma registrata | «punto 4» | assente: non approva |
| Prompt pianificati o cross-sessione | verificato su forme registrate | «punto 5» | off |
| Background | verificato su forma registrata | «punto 6» | l'input non conta |
| Formato notifica | verificato su forma registrata | «punto 7» | forma ignota: resta waiting |

## Limiti
- I token contano solo il transcript del coordinatore, non quelli dei sotto-agent.
- Un messaggio dell'utente scritto a turno in corso non genera un record user: non mette in pausa. `autopilota stop` va inviato a turno finito, oppure si usa Esc.

## Ripresa
Prossima fase: 05_hook.
