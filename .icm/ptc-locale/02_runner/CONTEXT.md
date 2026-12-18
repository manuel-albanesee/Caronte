# Fase 02_runner: interprete del piano e tool in sola lettura (TDD, ub-mode)

Comandi dalla root. Input unico vincolante: `docs/Caronte_PTC_Locale_Contratto.md` (fase 01). Se il contratto e il presente testo divergono, vale il contratto, salvo le correzioni esplicite della sezione "Correzioni al contratto" qui sotto, decise dopo la validazione della fase 01. Segnala ogni altra divergenza nell'handoff.

## Correzioni al contratto (premessa e sezioni 10, 11 e 15)
1. Chi invoca il runner nella v1: solo il coordinatore, tramite Bash, dopo GateGuard e passando da RTK. La Bash dei worker è limitata a `node .claude/routing/delivery.cjs check <id>`, quindi "e i worker che hanno Bash" (premessa e sezione 11) non si applica. La skill della fase 04 dovrà dirlo.
2. Aggancio al budget (sezione 10) diviso in due fasi:
   - questa fase implementa solo il lato runner (punto 1 della sezione 10): a fine esecuzione, anche se fallisce per un limite, il runner aggiunge una riga `{"at":<epoch ms>,"calls":<n>,"planHash":"..."}` a `<git-dir>/claude-routing-work/ptc-local/calls.jsonl`. La cartella va creata se manca e `at` resta fuori dagli hash;
   - la modifica di `.claude/routing/policy.cjs` (`ptcSeenAt` in `readState`, conteggio in `coordinatorPre`), il matcher del hook in `.claude/settings.routing.example.json` e il test dei 30 calls passano alla fase 05_budget. Il punto 4 della sezione 10 e la riga "02" della sezione 15 non valgono per questa fase: non toccare `.claude/routing/`, `.claude/hooks/` né `.claude/settings*`.
3. File della fase: un solo modulo `tools/ptc-local/ptc-local.cjs` (niente `tools/ptc-local/lib/`) e i test in `tests/ptc-local.test.cjs` (niente `tools/ptc-local/test/`). La sezione 15 è superata da questi percorsi, che sono quelli del manifest e della distribuzione (fase 06).

## Cosa fare
- Implementa `tools/ptc-local/ptc-local.cjs` (CommonJS, Node >= 22, nessuna dipendenza npm) secondo il contratto:
  - validazione del piano (grammatica e riferimenti) e interprete delle operazioni chiuse;
  - tool in sola lettura, limiti, sicurezza dei percorsi (realpath e denylist) e determinismo;
  - log di esecuzione `runs.jsonl` e record di conteggio `calls.jsonl` sotto `<git-dir>/claude-routing-work/ptc-local/`;
  - errori con codici ed exit code;
  - CLI: `<piano.json|->`, `--validate`, `--expect`.
- Esporta le funzioni pure (validazione, interprete, canonicalizzazione, hash) per i test. L'accesso al filesystem, la root e la cartella di log vanno iniettati, così i test usano directory temporanee.
- Risolvi i percorsi relativi al modulo (es. `__dirname`) in modo che funzionino anche nella copia installata in un altro progetto (fase 06).
- Scrivi i test in `tests/ptc-local.test.cjs` (`node:test`) prima del codice (ub-mode: rosso, verde, rifattorizza). Copri almeno:
  - piano valido e piani non validi: id duplicato, riferimento sconosciuto, campo ignoto;
  - ogni operazione e ogni tool;
  - ordinamento, e output identico byte per byte su due esecuzioni;
  - `E_PATH_DENIED` per percorso fuori root, symlink verso l'esterno e file in denylist;
  - superamento di `maxCalls`, `deadlineMs`, `maxOutputBytes`;
  - `--expect` con hash giusto e sbagliato;
  - record `calls.jsonl`: una riga per esecuzione, con `calls` uguale al numero di chiamate interne effettive, `planHash` uguale all'hash del piano, e append senza sovrascrivere;
  - assenza di `eval`, `new Function`, `vm` e `child_process` nel sorgente.

## Divisione del lavoro e vincoli
- CAPABILITY: write solo su `tools/ptc-local/ptc-local.cjs`, `tests/ptc-local.test.cjs` e l'handoff.
- Il codice dei tool non avvia processi figli, non usa la rete, non scrive nel repository e non legge variabili d'ambiente. L'unica scrittura ammessa è nella cartella di log sotto la git-dir.
- Qualità (la esegue l'orchestratore dopo la revisione): CRAP < 10 per funzione con crapper; dryer non analizza `.cjs`.

## Handoff
Scrivi `.icm/ptc-locale/02_runner/output/ptc-locale-001/handoff.md` con:
- log di azioni e motivi;
- esito dei test mirati;
- divergenze dal contratto;
- per la fase 05: formato esatto di `calls.jsonl` e come il runner ricava la git-dir;
- requisiti rimandati.

## Criterio di arresto
Fermati quando `node --test tests/ptc-local.test.cjs` è verde e l'handoff è scritto. Non modificare altri file.
