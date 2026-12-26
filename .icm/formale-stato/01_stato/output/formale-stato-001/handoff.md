# Handoff 01_stato (formale-stato-001)

## Esito
Completata. Nuovo modulo `.claude/routing/state.cjs`: lock con proprietario, generazione della delega, registro dei comandi già visti, journal con scrittura preparata e confermata, comandi `status` e `resume --confirm <generazione>`. Questa fase non lo collega ancora a `delivery.cjs`.

## Criteri coperti
- Un lock di un processo vivo non viene rubato, anche con una data vecchia; quello di un processo morto viene recuperato.
- EPERM ed EBUSY (Windows) sono ritentati; l'attesa ha un limite e poi risponde FV_BUSY.
- Stato illeggibile, chiavi doppie o generazioni incoerenti: sospensione, mai un permesso.
- Una delega v1 è migrata in memoria con un identificativo provvisorio.

## Log azioni e motivi
- Journal accanto allo stato: dopo un arresto a metà si sa se la scrittura è avvenuta.
- `resume` chiede la generazione esatta: chi riprende deve aver letto lo stato.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.

## Mutator: sopravvissuti equivalenti
- `f13a8aa5aa58`: `>=` o `>` sulla scadenza differiscono di un millisecondo.
- `f6a3d5c7dd6e`: `force` conta solo se il file temporaneo manca, cioè dopo una rinomina riuscita già coperta.
- `4423c1a1a8f5`, `2dc91d4f99c4`, `f2e7417a4d9a`: `readText` restituisce testo o null, e il testo vuoto dà lo stesso risultato.
- `347c7a6bd579`: a quel punto il lock esiste ed è protetto dalla guardia.
- `e6e1ca501ac8`: `>` o `>=` cambia solo un journal lungo esattamente quanto il limite, che resta valido anche compattato.
- `1ffc08529e30`: con pid zero o negativo anche il controllo successivo risponde falso.
- `1de9b8d8111f`, `94e95b585201`: ampiezza casuale della pausa tra due tentativi.
- `ca9fe7f6363e`: una delega letta ha sempre `requestId`, assegnato in migrazione.
- `77c242e130eb`: valore atteso di `Atomics.wait` su memoria mai modificata: la pausa non cambia senso.
- `b35d18914325`: `windowsHide` riguarda solo la finestra su Windows.

Dryer: 0 coppie toccate, 0 motivate, 115 non toccate, log 7d18ac29a1d3
