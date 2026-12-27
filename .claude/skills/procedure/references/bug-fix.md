# Bug: difetto riproducibile

Esito: test rosso prima e verde dopo. Worker: ecc-tdd-guide (ROUTING: regressione).

## Quando non usarla

- Il difetto non è riproducibile o la causa è ignota: prima /indaga.
- Il comportamento atteso non esiste ancora: usa feature.md.
- Cambia solo documentazione o configurazione senza logica.

## Passi

### P1 Riproduci

- Input: segnalazione, file sospetti trovati con Grep, comando che li esercita.
- Uscita: comando di riproduzione e output osservato, riportati nel brief come fatto.
- Verifica: il comando, rilanciato sulla baseline, mostra lo stesso errore.

### P2 Test rosso

- Input: riproduzione di P1 e file di test del piano.
- Uscita: un test mirato che descrive il comportamento corretto.
- Verifica: prima della correzione il test mirato fallisce sull'asserzione del difetto e l'handoff ne riporta il messaggio.
- Se il piano ha criteri, legali al test con `tests` ed `expect:"red-green"`; `check` ripete la prova rossa sulla baseline (CONSEGNA.md, «Criteri legati ai test»).

### P3 Correggi la causa

- Input: test rosso di P2 e file di codice del piano.
- Uscita: diff minimo sulla causa, senza guardie che nascondono l'errore.
- Verifica: test mirati verdi con ricevuta fresca e diff letto dall'orchestratore che tocca la causa (CONSEGNA.md, «Dopo la consegna»).

### P4 Qualità

- Input: diff della consegna, file di codice e test mirati del piano.
- Uscita: ricevuta di qualità e handoff con riga Dryer e log, come da ub-mode.
- Verifica: suite completa eseguita dall'orchestratore e ricevuta di qualità valida per il piano o per la fase.

## Quando fermarsi

- P1 non riproduce: BLOCCATO con i dati mancanti (versione, input, ambiente).
- Due correzioni fallite sullo stesso test: prima di un terzo tentativo serve una prova (CONSEGNA.md, «Stop dopo due correzioni fallite»; «Attack the Premise» di ub-mode).
- La correzione richiede file fuori piano: prepara un nuovo piano, non estendere quello attuale.
- Ricevuta di test o di qualità mancante o obsoleta: il lavoro resta aperto.
