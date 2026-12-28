Decisione di decisione-opus, 28/12/2026. Base 6ec294a (PR 74).
Causa: PR 74, formal (windows-latest). In «F01 T04: due piani nello stesso worktree, una sola delega» lo sconfitto riceve FV_BUSY invece di «Chiudi la delega»: delivery.authorize esegue Git dentro il lock e, con Git lento, supera il secondo di attesa. Rifiuto sicuro e voluto. Riprodotto 4 volte su 4 con 450-700 ms per spawnSync.
Scelta: il figlio CHILD di tests/grant-concurrency.test.cjs riprova solo per op 'authorize' e solo su FV_BUSY, al massimo 8 tentativi (circa 1 s di attesa l'uno, sotto i 15 s di runBarrier). enforce resta a un tentativo: lì FV_BUSY è parte di ciò che si verifica. CHILD è un testo eseguito in un altro processo: copia minima di patient, motivata.
Non indebolisce: ogni altro errore ferma la riprova e l'asserzione /Chiudi la delega/ resta.
Budget: la riprova con lo stesso id è idempotente (budget.cjs:59).
Compromesso: un lock orfano dà FV_BUSY solo dopo gli 8 tentativi.
Invalida: il vincitore tiene il lock oltre il tetto; si rivede la barriera, non l'asserzione.
Criteri:
1. Cambia solo tests/grant-concurrency.test.cjs, solo dentro CHILD; titoli e righe assert invariati; nessun Date.now aggiunto.
2. In CHILD enforceWorker non passa dalla riprova.
3. Con 450 ms per spawnSync, anche nei figli, il test passa 3 volte su 3; prima della modifica falliva.
4. Mutante in state.cjs, testo unico: `if (!mine) throw Error('Chiudi la delega scrivibile precedente con review ' + grant.id + '.');` -> `if (false) throw Error('Chiudi la delega scrivibile precedente con review ' + grant.id + '.');`: il test fallisce per asserzione, senza FV_BUSY.
5. Il file intero è verde.
