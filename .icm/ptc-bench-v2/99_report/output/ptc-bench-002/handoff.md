# Handoff 99_report (ptc-bench-002)

## Azioni
- Scritto `docs/Caronte_PTC_Benchmark.md`: 7 sezioni (Metodo, Overhead fisso, Punto di pareggio, Fan-out, Delega, Limiti, Conclusione); il blocco generato e stato copiato verbatim una sola volta tra i marcatori, fornito dal coordinatore (output di `ptc-bench.cjs report` sui 9 results.json). Il testo fuori dal blocco non ricopia i dati; cita righe e colonne.
- Scritto `tests/ptc-bench-doc.test.cjs`: sezioni e ordine, marcatori unici, protocollo dei 9 results.json, regola validCost per braccio, blocco identico a `buildReport` in memoria, riga `breakEven` nella Conclusione, nota abbonamento nei Limiti. Solo readFileSync/existsSync.
- Correzione dopo il primo run del coordinatore: la regola validCost e ora verificata per braccio (on solo nelle celle k con ptcCalls >= 1; off con ptcCalls 0; on-free senza vincoli).

## Motivi
- Esito negativo per la PTC riportato senza attenuazioni; `insufficiente` per k1 e per la cella delega dichiarato come tale.
- Nessun run con `conformanceVerifiable:false` nei results.json (verificato con ricerca testuale).

## Comandi
- Non ho eseguito node (vietato dal hook); i test sono stati eseguiti dal coordinatore (7 su 8 passavano prima della correzione).
- Ultimo comando: `node .claude/routing/delivery.cjs check 44970a7e-fbea-4ee4-95d9-61546b84df50` (esito nel report di consegna).

## Correzione frase delta
- In `docs/Caronte_PTC_Benchmark.md`, sezione Fan-out (riga 59), sostituita la frase «Il delta ON contro OFF si riduce al crescere di k ma resta positivo in ogni cella» con «Il delta ON contro OFF non scende in modo regolare al crescere di k (vedi colonna `delta %` del blocco) e resta positivo in ogni cella». Motivo: i delta % del blocco (k=1,3,5,10,20,50) non sono monotoni. Nessun numero ricopiato; blocco tra i marcatori e altro testo intatti.
- Comando di verifica: `node .claude/routing/delivery.cjs check 6410b927-2e9c-4026-9256-4d4c8e46bba5`.
