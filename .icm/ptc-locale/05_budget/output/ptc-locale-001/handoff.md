# Handoff 05_budget (worker, fase test-first)

## Log di azioni e motivi
- Scritto `tests/ptc-local-budget.test.cjs` (node:test, nessuna dipendenza), 18 test, stile "soglie del coordinatore": progetto temporaneo con git-dir propria, `budget.run(evento, env)`, policy balanced (strict via `CARONTE_DELEGATION`).
- I record di `calls.jsonl` si scrivono a mano in `<git-dir>/claude-routing-work/ptc-local/`; il runner non si avvia.
- Il setup fa una prima `Read` (inizializza `ptcSeenAt`) e attende 15 ms, così i record con `at = Date.now()` risultano strettamente successivi.
- `ptcSeenAt` e `reads` si leggono dal file di stato `<git-dir>/caronte-routing/session-<sha256(sessione)[0:16]>.json` (stesso schema di `stateFile`).
- Il caso "illeggibile" usa una cartella al posto di `calls.jsonl`.
- Il matcher si verifica sul JSON: voce PreToolUse con `coordinator-budget` in `command`/`args`, matcher spezzato sui non-alfabetici (è una regex `^(Read|...)$`), richiesti Bash, Read, Grep.

## Esito rosso (prima dell'implementazione)
18 test: 14 rossi, 4 verdi (file assente, cartella al posto del file, nuovo turno, agent_id: passano perché il comportamento senza conteggio coincide con quello attuale).
- 1, 2, 8, 10(parte "dopo la delega i record nuovi contano"), 13: nessun deny (atteso 'deny'): i record non entrano in `reads`.
- 3, 4, 7, 16: `reads` vale 2 invece di 7/12/9/12: nessun accumulo dei `calls`.
- 5: `ptcSeenAt` assente nello stato.
- 12: `ptcSeenAt` non avanza nella finestra nativeFlow.
- 14, 15: Bash non accumula (reads 1 invece di 31/6).
- 18: il matcher non contiene `Bash`.
Nessun fallimento da errore di setup.

## Limiti noti del contratto (non risolti)
- `calls.jsonl` è condiviso fra sessioni dello stesso repository: due sessioni parallele si addebitano a vicenda.
- Il file cresce senza rotazione.
- `delivery.cjs check` risponde "Nessun test mirato autorizzato": eseguito `node --test tests/ptc-local-budget.test.cjs`.
- I test dipendono da piccole attese (15 ms) per garantire `at > ptcSeenAt`.

## Orchestratore (implementazione dei file di controllo)
- `policy.cjs`: `pendingPtcCalls` (somma i `calls` dei record di `calls.jsonl` con `at` > `ptcSeenAt`, avanza il marcatore; senza marcatore parte da ora; fail open), `ptcRecord` (scarta righe malformate e `at` nel futuro), `coordinatorPre` spezzato in `coordinatorRead`, `coordinatorBash`, `coordinatorEdit`/`editTarget`, `inNativeFlow`; azzeramenti di `coordinatorPost` e `newTurn` avanzano `ptcSeenAt`. Bash non conta come lettura: nega solo comandi che nominano `ptc-local.cjs` a budget esaurito.
- `settings.routing.example.json`: matcher PreToolUse di coordinator-budget con `Bash`.
- Revisione (ecc-code-reviewer): 2 rilievi, entrambi corretti con test di regressione (invocazioni con `;`, `|`, `$()`, `cd` aggiravano il controllo; record con `at` futuro nascondevano i successivi).
- Test: `tests/ptc-local-budget.test.cjs` 20/20; suite completa 489 passati, 0 falliti. CRAP < 10 sulle funzioni nuove o toccate; `recentNativeFlow` (15.5) era già sopra soglia e non è stata toccata. Mutator non eseguito.
- Non toccato (vincolo del contratto): il commento in testa a `.claude/hooks/coordinator-budget.cjs` elenca ancora il matcher senza Bash.
- Limiti noti: `calls.jsonl` condiviso fra sessioni dello stesso repository; nessuna rotazione; i progetti già installati ricevono il nuovo matcher solo quando l'installer riallinea i settings (fase 06).
