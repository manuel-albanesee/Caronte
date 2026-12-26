# Refactoring: cambio interno

Esito: comportamento esterno invariato. Worker: implementazione-sonnet (ROUTING: sviluppo).

## Quando non usarla

- Cambia un risultato visibile, un messaggio o un'interfaccia usata da altri: usa feature.md o bug-fix.md.
- Il codice è già chiaro e locale e nessuna metrica lo segnala: lascialo, come da ub-mode.

## Passi

### P1 Fissa il comportamento

- Input: file da cambiare e test che li esercitano, trovati con Grep.
- Uscita: elenco dei test mirati che fissano il comportamento; se mancano, prima una consegna di soli test con codice invariato.
- Verifica: i test mirati passano sulla baseline prima di ogni modifica al codice.

### P2 Cambia a piccoli passi

- Input: test di P1 e file di codice del piano.
- Uscita: diff sui soli file di codice del piano, con i test di P1 invariati.
- Verifica: gli stessi test mirati restano verdi con ricevuta fresca e il diff letto non modifica né rimuove test esistenti.

### P3 Qualità

- Input: diff della consegna, file di codice e test mirati del piano.
- Uscita: ricevuta di qualità e handoff con riga Dryer, log e mutanti sopravvissuti gestiti come da ub-mode.
- Verifica: suite completa eseguita dall'orchestratore e ricevuta di qualità valida per il piano o per la fase.

## Quando fermarsi

- Un test esistente va cambiato per passare: non è più un refactoring, fermati e riclassifica la richiesta.
- P1 non trova test e non se ne possono scrivere di onesti: BLOCCATO, non cambiare il codice.
- Due correzioni fallite sullo stesso test: prima di un terzo tentativo serve una prova (CONSEGNA.md, «Stop dopo due correzioni fallite»).
