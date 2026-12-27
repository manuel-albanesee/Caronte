# Handoff 02_rapporto (formale-finale-001)

## Esito
`docs/Caronte_Verifica_formale_Rapporto.md` chiude il piano: garanzie, casi T01–T32, problemi trovati, qualità dei test, tempi, ciò che non è provato e limiti. `tests/formal-report.test.cjs` lo confronta con `formal/properties.json`.

## Criteri coperti
- Casi T01–T32 tutti presenti e uguali al registro; una riga in meno o diversa fa fallire il test.
- Piattaforme non qualificate dichiarate: sessione reale di Claude Code, Sandlock, MXC, budget reale.
- CRAP di `install()` e delle altre funzioni vecchie dichiarato come preesistente.
- Mutanti rimasti: motivi nell'handoff della fase 01, conteggio del codice precedente nel rapporto.

## Log azioni e motivi
- La tabella dei casi è generata dal registro, non scritta a mano.
- Il conteggio del codice precedente è un limite superiore: ogni file è misurato con i suoi test, non con tutta la suite.
- Prova di installazione: versione precedente al piano, poi questa, poi ripristino. 63 file cambiati, zero differenze alla fine; con un file modificato a mano il ripristino si rifiuta. Dipendenze esterne escluse dalla prova.

Dryer: non applicato (nessun codice di produzione nel diff).
