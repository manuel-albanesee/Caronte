# Handoff due-piani-test-001 (fase 01_test)

## Azioni
- Nel template CHILD di tests/grant-concurrency.test.cjs, prima del try finale, aggiunta la funzione patient: riprova la sola chiamata authorize e solo su error.code FV_BUSY, al massimo 8 chiamate in tutto (left da 7 a 0).
- Tra un tentativo e l'altro, sleep(10) usando il sleep gia presente (Atomics.wait). Scelta: il brief non prevedeva attesa, ma il contratto (requisito 1) la richiede; il valore 10 ms e una scelta mia, da confermare.
- Riga authorize cambiata in: patient(() => delivery.authorize(root, data.id, data.event)). La riga enforce e invariata. Nessuna modifica fuori dal CHILD.

## Motivi
- FV_BUSY e il solo errore di lock ritentabile; authorize e idempotente (budget.cjs:59), quindi ripetere la chiamata e sicuro. Enforce resta a un tentativo per il requisito 3.
- La copia di patient dentro CHILD e voluta: STRESS e CHILD sono testi eseguiti in processi separati.

## Test eseguiti
- Comando: node --test tests/grant-concurrency.test.cjs (dalla root /home/user/Caronte).
- Esito osservato: 14 test, 14 pass, 0 fail, durata circa 18.4 s.
- Non eseguiti in questa fase: il test mirato di T04 con il pattern, il mutante su state.cjs e la prova con preload lento. Sono nel verify della fase, da verificare li.
- delivery.cjs check non eseguito (non autorizzato nel container).

## Mutante e prova lenta
- Mutante e prova lenta: verificati dal verify della fase (run.json), non eseguiti qui.

## Qualita
Dryer: non misurato. Motivo: la fase cambia solo un template di test e copia patient dentro CHILD perche STRESS e CHILD girano in processi separati; la duplicazione e voluta e non e stata passata a tools/ub-quality.
