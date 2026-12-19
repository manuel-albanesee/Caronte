# Handoff 01_server

File toccati
- tools/ptc-local/ptc-mcp-server.cjs (nuovo)
- tests/ptc-mcp-server.test.cjs (nuovo)

Scelte non ovvie
- Tool con argomento `plan` come stringa JSON (ptc_run accetta anche `expect` facoltativo); runner invocato con root=process.cwd(), useWorker true.
- initialize: restituisce la versione richiesta se fra 2025-06-18, 2025-03-26, 2024-11-05, altrimenti 2025-06-18.
- Risposte del client (result/error senza method) ignorate; notifiche senza risposta; messaggio non oggetto/non richiesta -> -32600 con id null.
- Riga oltre 1 MiB: scartata con -32600 (id null), anche se arriva in piu chunk; il server prosegue con la riga successiva.
- Piano mancante/tipo errato -> risultato isError con E_SCHEMA; tool ignoto -> -32602; errori interni -> -32603 generico senza percorsi.
- I test in-process usano process.chdir su una fixture temporanea (il processo di test e dedicato al file).
- Crapper/mutator non eseguiti (compito dell'orchestratore).

Esito check: vedi report finale del worker.
