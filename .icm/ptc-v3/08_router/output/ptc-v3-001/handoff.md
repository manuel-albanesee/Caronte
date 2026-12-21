# Handoff 08_router

## Azioni e motivi
- Creato `tools/ptc-local/router.cjs`: route (regole in ordine, un helper per regola), cost (BigInt, null se tariffa non valida; formula propria perche' token-usage.cjs usa pesi relativi, non tariffe), observe, summarize. Confronto solo fra interi.
- `ptc-local.cjs`: aggiunto `observeRoute` (try, `route:{error:'router_failed'}`) chiamato in `recordAttempt` dopo il controllo telemetria; config solo da `opts.router`/`opts.routerConfig`. Nessuna nuova chiave env.
- `ptc-mcp-server.cjs`: non toccato (nessun tool nuovo, `source` gia' nel record).
- Contratto sezione 13.5 dopo 13.4.
- Forma dell'estimator (scelta mia): `{l0:tokens, l1:tokens, retryIncluded?, uncertain?}`; `config.rates`, `config.retry`, `config.marginBp`, `config.profileExcluded`, `config.isolation`.

## Mappa test -> criterio (tests/ptc-router.test.cjs)
- costanti: C0/C1; cost tests: C2; ordine regole: C0; confini per 4 margini: C1; default/RangeError/retry: C1/C2; observe: C4; summarize: C5; aggancio: C3; guard sorgente: C7; TOOLS: C6.

## Esito check
`node .claude/routing/delivery.cjs check 33d9e8b0-...`: ok, 4 file exit 0. Ricevuta: `.git/claude-routing-work/33d9e8b0-1498-407d-b441-969018c5634e/test.json`.

## Vincoli aperti / limiti noti
- Default senza tariffe ne' estimator: suggerisce solo L0 (no_recipe/single_tool/no_estimate). Nessun costo controfattuale.
- Mutator e crapper non eseguiti (spettano al coordinatore). Possibile mutante equivalente: `out('L0','no_estimate',m)` finale di `route` (irraggiungibile, rete di sicurezza).
- Il test d'aggancio con PLAN usa un piano di forma presunta; asserisce l'uguaglianza degli esiti e il campo route, non il successo del piano.
- Dopo il mutator (84/92): esportati `cmpStr` e `out` per test diretti; aggiunti test su ordine chiavi (prefissi), monetary con un solo costo, unknown_rate con un solo costo null. Equivalenti residui possibili: cmpStr con chiavi uguali (mai confrontate da sort su chiavi distinte), coperto solo dal test diretto.
- File di controllo: nessuno.
