# PR 14 (P06b, R7): autopilota con stato transazionale

Decisione prodotta da decisione-opus il 26/12/2026 (T27, T28, T29, T32; proprietà F10).

1. Stato v2: `{version: 2, revision, stopEpoch, policyDigest, worktree, session, limits: {maxContinuations, maxTokens, validMs}, lastEventId, …campi v1}`. Ogni scrittura passa da `state.withLock` sul lock dello stato: 250 ms per l'hook Stop, 1000 ms per prompt e CLI. `commitIf` scrive solo se `revision` e `stopEpoch` sono quelli letti: uno stop arrivato nel frattempo vince sempre.
2. L'impronta comprende la policy (configurazione formale, o `formal:absent` con l'hash di policy.json) e richiede un worktree pulito anche dai file non tracciati e non ignorati, elencati per nome nel rifiuto.
3. Transizioni: `approva` valido porta a pending; `stop` porta sempre a off e aumenta stopEpoch; un prompt comune annulla pending e mette in pausa on; un evento Stop ripetuto non fa nulla; policy, worktree o limiti cambiati portano a off; un transcript ambiguo (messaggio senza uuid) mette in pausa on e annulla pending; se il confronto fallisce nessuna scrittura e nessuna continuazione.
4. Migrazione: pending v1 è annullato, on e waiting v1 vanno in pausa: serve una nuova conferma. Gli altri stati restano leggibili.
5. Un errore interno dell'hook Stop non continua mai: messaggio e, se possibile, pausa.
6. Rinviati: il tetto di token dal registro budget (PR 15 e 16) e la nuova verifica dell'autorizzazione prima di ogni delega della continuazione (PR 16).
