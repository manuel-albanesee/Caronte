Decisione di decisione-opus, 28/12/2026.
Scelta: orologio virtuale nel test. Date.now diventa un contatore, Atomics.wait lo fa avanzare del timeout richiesto e ritorna 'timed-out' senza dormire.
Perché: acquire (.claude/routing/state.cjs) legge Date.now e Atomics.wait dai globali a ogni chiamata; l'orologio misura solo l'attesa voluta dal codice, non i processi Git. autopilot.cjs non usa Date.now (l'istante arriva come parametro). state.cjs:117 usa new Date(), senza effetti. waitIdle (state.cjs:434) è di drain, fuori dai percorsi.
Scartate: limite oltre 1000 (non distingue Stop da comando), salto su Windows, intercettare solo timeoutMs (non prova l'attesa).
Compromesso: un rallentamento dello Stop fuori dall'attesa del lock (Git lento) non è più colto; è il rumore che si toglie.
Caso che invalida: errori EPERM/EBUSY/EACCES ripetuti mentre readOwner rilegge il lock (fino a 280 ms per giro), oppure acquire che attende con qualcosa di diverso da Atomics.wait/Date.now.
File modificabile: solo tests/autopilot-v2.test.cjs (helper virtualClock vicino a cliStop, corpo del test «F10 T32: stato occupato…»).
Criteri:
1. Titolo identico (citato in formal/properties.json) e stesso numero di test di primo livello.
2. Restano tutte le asserzioni attuali, compreso stopMs < 900 con messaggio 'Stop attende poco'.
3. Nuove: stopMs >= 250, promptMs >= 1000, cliMs >= 1000, promptMs > stopMs.
4. Passa 20 volte su 20.
5. Passa con 250 ms di ritardo per ogni spawnSync (preload fuori dal repository, che cattura Atomics.wait prima dell'helper).
6. Fallisce su 'Stop attende poco' se STOP_WAIT_MS = 1000.
7. Fallisce, senza bloccarsi, se acquire ignora la scadenza (limite dell'helper: 10000 ms virtuali) o se non attende (>= 250 non rispettata).
8. Date.now e Atomics.wait ripristinati (try/finally più t.after); gli altri test del file passano.
9. Codice di produzione invariato.
Schizzo:
function virtualClock(t, limit = 10000) {
  const realNow = Date.now, realWait = Atomics.wait; const base = realNow(); let ms = base;
  Date.now = () => ms;
  Atomics.wait = (_a, _i, _v, timeout) => {
    if (!(timeout >= 0 && timeout < Infinity)) throw new Error('attesa senza limite');
    ms += timeout; if (ms - base > limit) throw new Error(`orologio virtuale oltre ${limit} ms`);
    return 'timed-out';
  };
  const restore = () => { Date.now = realNow; Atomics.wait = realWait; }; t.after(restore);
  return { restore, timed(fn) { const s = ms; const r = fn(); return { r, ms: ms - s }; } };
}
Fatti misurati: senza ritardi onStop 288 ms (254 di attesa del lock, 24 per 4 processi Git); con 250 ms di ritardo per processo 1294 ms (attesa 263) e fallisce con 'Stop attende poco', lo stesso errore delle CI Windows delle PR 66 e 71 (job 161410875796 e 161714874549).
