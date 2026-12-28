Decisione di decisione-opus, 28/12/2026. Base dba7286.
Criterio: i due test misurano ciò che decide il codice (operazioni e attese), non la velocità della macchina. Nessun controllo indebolito, titoli invariati, codice di produzione invariato.
Causa: PR 72, test (windows-latest, 24), secondo giro: «50 giri a due processi» 71227 ms contro 60 s e «costo di una registrazione» mediana 254 ms contro 100, per il disco lento del runner. Ogni altra asserzione era verde.

T2, tests/inflight.test.cjs «F08 T07: costo di una registrazione»
- Contatori su fs.fsyncSync, fs.renameSync, fs.linkSync, Atomics.wait (ms richiesti) e child_process.spawnSync (destrutturato in state.cjs:4: serve un require fresco di state.cjs dopo la sostituzione).
- 50 begin: fsync 1 per ognuna (writeSynced non passa da retrying); mediana di rename 1, link 1, attese 0; spawnSync 0; inFlight 50.
- Contesa deterministica nello stesso test: active.lock di un altro processo vivo (senza host isDead è false). Un begin lancia FV_BUSY, almeno 1 attesa, ogni attesa tra 10 e 40 ms, active.lock invariato. Costa circa 1 s.
- Compromesso: il numero di attese della contesa dipende dalla macchina, quindi solo minimo 1.
- Invalida: una scrittura sincronizzata in più voluta in begin; si aggiorna il test con una decisione.

T1, tests/grant-concurrency.test.cjs «F01 T03: 50 giri a due processi»
- Il limite di 60 s poteva cogliere: attese inutili o lunghe nel lock, costo che cresce coi giri, scritture in più, blocchi. I blocchi sono già coperti dalle scadenze (WAIT_MS 15 s, risposta 30 s, lock 10 s), che restano.
- Tolti started e l'asserzione finale sulla durata. I figli (STRESS) contano solo dentro l'azione, dopo gate(): waits, minMs, maxMs, failures (chiamate fs che lanciano EEXIST, EPERM, EBUSY, EACCES), fsync, linkOk, busy (FV_BUSY assorbiti da patient). Contatori azzerati a ogni passo e riportati nella risposta in cost.
- Il padre verifica per ogni passo e figlio: waits <= failures; se waits > 0, minMs >= 10 e maxMs <= 40; fsync dello sconfitto 0; fsync del vincitore uguale alla costante del passo (authorize, bind) in tutti i 50 giri; nel passo count linkOk 300 per figlio, fsync 0, contatore 600. busy solo nei messaggi.
- Le costanti di fsync di authorize e bind si misurano su dba7286 e si scrivono come letterali con commento.
- Invalida: un compact del journal nei 50 giri (JOURNAL_LIMIT 256 KB); va verificato che non avvenga.

Criteri:
1. Nessun hrtime o Date.now usato come asserzione nei due test; restano solo le scadenze anti-blocco.
2. T2: i conteggi sopra. 3. T2: la contesa sopra. 4. T1: le verifiche sopra.
5. Entrambi verdi 3 volte di fila; metodi sostituiti ripristinati (finally o t.after); gli altri test dei file verdi.
6. Mutanti in .claude/routing/state.cjs, testo unico:
- M1 `fs.fsyncSync(fd);` -> `fs.fsyncSync(fd); fs.fsyncSync(fd);`: lo uccidono T1 e T2.
- M2 `sleep(10 + Math.floor(Math.random() * 31))` -> `sleep(100 + Math.floor(Math.random() * 31))`: lo uccide T2 (T1 solo con contesa).
- M3 `const code = tryLink(temp, lock);` -> `pause(); const code = tryLink(temp, lock);`: lo uccidono T1 e T2.
7. Entrambi verdi con disco lento simulato (ritardo reale a ogni fsyncSync): il vecchio T2 con 150 ms per fsync supera i 100 ms di mediana.

Schizzo per il figlio:
let on=false; const c={waits:0,minMs:1e9,maxMs:0,failures:0,fsync:0,linkOk:0,busy:0};
const W=Atomics.wait; Atomics.wait=(a,i,v,ms)=>{ if(on){c.waits++;c.minMs=Math.min(c.minMs,ms);c.maxMs=Math.max(c.maxMs,ms);} return W(a,i,v,ms); };
for (const m of ['linkSync','renameSync','unlinkSync','rmSync','readFileSync','fsyncSync']) { const o=fs[m]; fs[m]=(...a)=>{ try{ const r=o(...a); if(on&&m==='linkSync')c.linkOk++; if(on&&m==='fsyncSync')c.fsync++; return r; } catch(e){ if(on&&['EEXIST','EPERM','EBUSY','EACCES'].includes(e.code))c.failures++; throw e; } }; }
