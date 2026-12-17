# Handoff 02_poc_ptc
- Scritto prima tests/ptc-poc.test.cjs (8 test, ub-mode): rosso, modulo runner assente (1 test fallito, 0 pass).
- Creato tools/ptc-poc/ptc-runner.cjs con codice minimo (runPtc, buildRequest, trasporto fetch, executor docs): verde 8/8.
- Funzioni piccole, un solo percorso per errori/timeout dei tool; il test dry-run usa un preload tmp che fa fallire fetch.
- Aggiunta la sezione 7 "PoC" a docs/Caronte_Programmatic_Tool_Calling.md. Nessuna rete, nessuna chiave; --live resta all'utente.
