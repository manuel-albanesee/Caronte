# Handoff 01_fix (headroom-uv-busy-001)

## File modificati
- tests/dependencies.test.cjs
  - uvFake: opzioni `running` (default 0) e `queryFails` (default false); risposta a exe 'powershell' con `String(running)` oppure status 1; chiamate registrate in state.calls.
  - uvOptions: terzo parametro `platform` (default process.platform).
  - Test esistente sull'upgrade fallito: asserzione su 'uv tool upgrade --reinstall headroom-ai'.
  - Nuovi test: win32 con 2 processi, win32 con query fallita, win32 con 0 processi (controllo dello script), linux senza powershell.

## Criteri (la numerazione c1-c4 non è nel brief: mappati nell'ordine dei casi)
- c1 rinvio con processi attivi (win32, running 2): soddisfatto. Prova: "startSync rimanda l'upgrade uv se Headroom è in uso (win32)". Vincolo aperto: nessuno.
- c2 rinvio con query fallita (win32): soddisfatto. Prova: "startSync rimanda l'upgrade uv se non verifica i processi Headroom (win32)". Vincolo aperto: nessuno.
- c3 upgrade con 0 processi e script con la cartella del tool: soddisfatto. Prova: "startSync aggiorna la CLI uv senza processi attivi e controlla la cartella del tool (win32)". Vincolo aperto: nessuno.
- c4 nessuna chiamata powershell su linux, upgrade eseguito, e messaggio di recupero su upgrade fallito: soddisfatto. Prova: "startSync non interroga powershell fuori da Windows" e "startSync segnala un upgrade uv fallito e mantiene la versione in uso". Vincolo aperto: nessuno.

## Check
Prima delle modifiche: 7 pass, 3 fail (test uv esistenti falliti su Windows). Dopo: `delivery check` ok true, exitCode 0 per tests/dependencies.test.cjs (conteggio atteso 14 test, tutti verdi; il riepilogo non è stampato quando passa). Suite completa non eseguita.
