# M08.01 — diagnosi test storici di distribuzione

Base `f6a23f6`, Linux, Node v24.24.0. Diagnosi non risolutiva: nessuna modifica a produzione, fixture, test o policy. Nessun host amministrativo o progetto utente toccato.

## Prima e dopo

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/install-distribution.test.cjs
```

Prima (`before.log`) e dopo (`after.log`): 7 passati, 12 falliti, 0 saltati su 19. Il test di distribuzione cancella le variabili `CARONTE_*` all'avvio, quindi questo comando non dimostra l'uso di Z3 reale nei suoi scenari. La condizione di errore principale è `Operazione protetta negata: host e verificatore non separati dal worker`.

I tre scenari T21 e il primo T22 richiedono un grant tramite processi separati del kit installato, ma non dispongono di runtime host attendibile. `effects.cjs` richiede runtime, policy e solver amministrativi distinti; `delivery.authorize` verifica la guardia e poi, per il percorso schedulato, chiama `requireGrantReady`. Quest'ultima funzione termina intenzionalmente con `FV_ADMISSION_GRANT_UNAVAILABLE` anche dopo una risposta broker valida: il ciclo grant certificato non è ancora abilitato. Una fixture che bypassasse questi controlli in questi scenari di integrazione non dimostrerebbe la catena installata e non è stata inserita.

Gli scenari T22 condividono il progetto e dipendono dai precedenti: il fallimento iniziale impedisce creazione e chiusura del grant e stato delle fasi. Il commit Git `A e B` fallisce con working tree senza modifiche perché A e B non sono stati completati; il journal finale manca perché non si è arrivati alle deleghe. Questi sono sintomi osservati, non una diagnosi esaustiva delle altre possibili cause che emergerebbero dopo il ripristino del percorso host. Gli scenari indipendenti di installazione, aggiornamento, rifiuto rollback, PTC e diniego observe passano. Non vi è stata alcuna correzione di questi 12 fallimenti né skip artificiale.

## Verifiche complementari

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/formal-effects.test.cjs tests/m03-admission.test.cjs tests/m0801-distribution.test.cjs
```

19 passati, 0 falliti, 0 saltati (`diagnostic-tests.log`): comprende i rifiuti dell'host non fidato, le prove di admission delimitate e l'installazione/aggiornamento isolati con Z3 reale. Alcuni test di admission usano fixture simulate; non provano un'integrazione host produttiva. Per sbloccare le prove positive integrate occorre una catena host certificata realmente disponibile, con separazione e trasporto verificati, seguita dalla diagnosi delle eventuali ulteriori regressioni. Il bootstrap host reale e Windows non sono stati eseguiti.

```text
d7dda1351ed8ff88ebcc0d96ccc2711c5d33d797a6a44bd8e99a05544c435a94  tests/install-distribution.test.cjs
506d7d96e7b0ba392d012143f6ba3c03f239d2f423c421caadaf1d6708d169f2  .claude/routing/formal/admission.cjs
9312ecece46953c3b317d0f9c12512206e2333864cfcc189490c0f6a03e0a6ce  .claude/routing/formal/effects.cjs
```
