# Handoff 03_rimozione (ptc-headers-match-001)

## Log (Keep a Log)

- Modificato il preambolo di `ptc_run` in `tools/ptc-local/ptc-mcp-server.cjs`: restano `icm_summary`, `file_stats` e `multi_grep`; `file_headers` esce dal testo prima di `Ricette:`. Motivo: la misura 02 non confermava R4 (A 0.0552, C 0.0731, risposte da circa 17 KB in 2 sessioni su 3).
- Frase sul Grep: inserita ("Per campi iniziali di molti file usa Grep."), limiti rispettati (descrizione sotto 1500 caratteri, schema sotto 2200 byte).
- Ricetta `file_headers`, opzione `match` e stringa `use` invariate; test di adozione e headers-match aggiornati per asserire l'assenza nel preambolo (eseguiti dall'orchestratore).
- Misura reale su R3, R4, R8: 17 righe su 18, spesa 0.8767 USD, fermata per budget (tetto 0.85); manca una sessione C di R8. Esito accettato, non rilanciato.
- Esito: R4 C con file_headers 0/3; mediana R4 C da 0.0731 a 0.0589 (A 0.0533); R3 conferma il vantaggio (A 0.0426, C 0.0379); complessivo -1.3%, decisione restare opt-in, coerente con la regola.
- Aggiunta in `docs/Caronte_PTC_Benchmark.md` la sottosezione "Conferma dopo la rimozione" (dopo "Correzione di R4", prima di "## Conclusione", 7 sezioni "## ") e una frase in "## Conclusione" che rimanda alla sezione.

- Le ricevute del run ptc-adoption restano storiche: il suo verify 01 pretende la frase "usala subito", tolta di proposito qui.

## Verifiche

- Test mirati: passati (eseguiti dall'orchestratore).
- crapper: massimo 7.0.
- mutator: 6 uccisi, 0 sopravvissuti.
- Questo worker non ha eseguito comandi di shell; fase di sola documentazione per i tre file scritti, quindi tool di qualità esenti.
