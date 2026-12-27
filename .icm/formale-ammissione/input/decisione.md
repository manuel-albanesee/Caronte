# PR 13 (P06b): delega e debito nella stessa transazione

Decisione prodotta da decisione-opus il 26/12/2026 (T25, T32; proprietà F02, F08, F11).

1. `light-path.evaluate` valuta senza scrivere: ritorna `{ok, mode, effects}`, con effetti di tipo `ref` (baseline fissa del debito) e `file` (`light.json`, `transferred.json`). `gate()` resta come valutazione seguita dalla scrittura.
2. `policy.checkRouting` ritorna la valutazione da ripetere; `delivery.authorize` la ripete sotto il lock della delega e passa gli effetti a `state.authorize`. Un diniego non scrive nulla.
3. Prima degli effetti si scrive `admission.json` (intenzione, con contenuto nuovo e precedente di ogni effetto); si cancella dopo `active.json` e il journal.
4. Recupero dopo un arresto: se la delega con stessa richiesta e generazione esiste, gli effetti si completano; altrimenti si annullano e tornano al contenuto precedente (il ref si cancella solo se prima non c'era). Nessun recupero apre una delega.
5. `active.json` illeggibile o `admission.json` non riconoscibile: stato sospeso, si riprende con `resume --confirm`; un'intenzione illeggibile è messa da parte come `.scartato`.
6. Un debito già trasferito a una fase non passa a un'altra: il secondo RIMEDIO è negato con il messaggio del trasferimento. La stessa richiesta ripetuta è idempotente.
7. I messaggi di diniego esistenti non cambiano.

Semplificazione rispetto alla decisione: la delega di scrittura richiede sempre REVIEW_ID anche in ICM, quindi non serve una transazione separata di tipo `icm`; se REVIEW_ID manca, gli effetti nascono comunque solo con la delega.
