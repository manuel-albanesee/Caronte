Decisione di decisione-opus, 28/12/2026. Base 74f4faa (PR 74).
Causa: PR 74, test (windows-latest, 24). DEAD in tests/grant-state.test.cjs:17 è il pid di un processo già finito; Windows lo riassegna e isDead lo vede vivo: FV_BUSY nei test «.break occupato per un attimo…» e «lock morto sparito prima della rilettura…». Non è lentezza. Simulazione (kill(pid,0) riuscito sotto 4194304, /proc/<pid>/stat assente): 7 test su 67 falliscono.
Scelta:
- tests/grant-state.test.cjs:17: `const DEAD = 2147483646; // pid mai assegnabile: oltre pid_max di Linux (4194304), non multiplo di 4 su Windows`
- tests/ub-runners-python.test.cjs:130: `function deadPid() { return 2147483646; }` con lo stesso commento. Nessun test la chiama due volte.
- Costante locale, come tests/mutants-deliv.test.cjs:357. I test con figli veri («recupero: kill reale tra intent e rename») restano.
Compromesso: i test provano «pid che non esiste», non «processo esistito e poi morto»; quel caso resta nel test con il figlio vero.
Invalida: un codice di produzione che rifiuti i pid oltre pid_max.
Criteri:
1. In nessuno dei due file resta `spawnSync(process.execPath, ['-e', '']).pid`; 2147483646 c'è in entrambi.
2. Rispetto a 74f4faa cambia una sola riga per file (eventuale riga di commento in più); titoli e righe assert identici; nessun altro file fuori da .icm.
3. I due file sono verdi (grant-state 67 su 67).
4. Con la simulazione, in grant-state falliscono solo i 2 test che richiedono un pid vero: «withLock: stesso pid con startId diverso recuperato (Linux)» e «recupero: kill reale tra intent e rename». La versione 74f4faa ne fa fallire 7, compresi i due della CI.
5. Con la simulazione i test cleanStale di ub-runners-python sono verdi.
Emendamento (28/12/2026): in tests/ub-runners-python.test.cjs si toglie anche la riga 6 `const { spawnSync } = require('node:child_process');`: dopo la sostituzione di deadPid spawnSync non è più usato ed eslint (no-unused-vars) farebbe fallire il job lint della CI. Il criterio 2 per quel file ammette quindi la riga del pid più la rimozione di quella sola riga; grant-state invariato.
