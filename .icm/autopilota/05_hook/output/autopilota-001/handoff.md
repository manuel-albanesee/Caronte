# Handoff 05_hook (autopilota-001)

## Esito
- `.claude/hooks/coordinator-stop.cjs` chiama `onPrompt` su UserPromptSubmit e `onStop` su Stop; `tests/autopilot-hook.test.cjs` è nuovo. 81 test mirati verdi, funzioni toccate sotto CRAP 10, 10 mutanti uccisi su 10.

## Azioni e motivi
- Scritto da implementazione-sonnet (Sonnet 5.5 medium) in una copia candidata; portato qui dall'orchestratore dopo la lettura del diff, perché `.claude/hooks` contiene file di controllo.
- `stopCheck` ha sempre la precedenza: se blocca, l'autopilota non viene chiamato.
- `main` legge fd 0 direttamente. La prima stesura usava `process.stdin` come default: con dati in ritardo la lettura falliva con EAGAIN e l'hook usciva senza eseguire nemmeno `stopCheck`. Riprodotto e coperto da un test con 300 ms di ritardo.
- `run` scomposta in `projectRoot` e `dispatch` per restare sotto il limite di complessità.

## Punti non verificabili senza sessione
| Punto | Esito | Comportamento sicuro |
|---|---|---|
| Blocchi Stop consecutivi | rischio dichiarato; simulato con Stop ripetuti (test C5) | paused, mai done |
| Esc o continuazione interrotta | rischio dichiarato; simulato (test C4) | paused |
| Hook in una sessione Claude vera | non provato: solo eventi simulati e processo figlio | fail open, exit 0 |

## Ripresa
Prossima fase: 06_doc.
