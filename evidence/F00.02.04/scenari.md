# F00.02 — Riproduzione e casi aggiunti

La funzione sotto test è `.claude/routing/formal/budget.cjs`, identica per SHA-256 al file della revisione del piano `d75f0f5374c9220a0d428f91d8334aeb57971a57`. Il file del pacchetto `budget-probe.cjs` e il log originale sono conservati rispettivamente in `formal/synthesis/budget-probe.cjs` e `formal/synthesis/budget-baseline.log`: entrambi confrontati byte per byte con gli originali del pacchetto.

La riproduzione è esaustiva e deterministica: nessun generatore casuale, seed non applicabile; L da 1 a 12, q da 0 a L, r da 0 a L+1 inclusi, 908 combinazioni. Ogni coppia parte da un registro vuoto: prima riserva q, poi r con ID distinto. L'oracolo indipendente usa soltanto l'aritmetica q+r ≤ L per esito, quota totale attesa e numero di record; controlla anche consumo zero, assenza di sospensione e identità dello stato in caso di rifiuto. `audit` è un controllo supplementare, non l'oracolo.

Il log originale contiene nove scenari e il conteggio complessivo, non i dettagli delle singole coppie: l'esecuzione dello script originale riproduce esattamente il log; il test separato confronta ogni coppia con l'oracolo indipendente. Per L=10, q=7 e consumo misurato 12, settle restituisce overrun, C=12, R=0 e sospensione con quota 7; la prenotazione successiva è sospesa.

## Casi aggiunti

- Riduzione del limite: in un registro persistito, una quota 7 ammessa con L=10 è seguita da una richiesta con L=6. Risultato: suspended, L=6 e sospensione `{id:null, used:7, quota:6}`. Il caso esercita `update` e il cambio di configurazione, non soltanto le funzioni pure.
- Identità uguale e contenuto differente: stessa quota 7 e stesso ID, ma digest diverso. Risultato: conflict e identica istanza del registro, senza seconda prenotazione. Il digest è un rappresentante del contenuto; il test non verifica un protocollo esterno di calcolo del digest.

Queste sono verifiche sequenziali locali, non dimostrano concorrenza, crash, tetto provider o corrispondenza formale Lean–JavaScript. Restano valide le limitazioni della ricevuta F00.01.04.
