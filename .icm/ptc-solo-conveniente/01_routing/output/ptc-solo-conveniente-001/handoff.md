# Handoff 01_routing

Base a5e3d1c. Codice e test scritti da due deleghe a implementazione-sonnet, diff letto dall'orchestratore.

## Azioni e motivi
- `policy.cjs`: `ptc_run` negato sempre al coordinatore (`ptc_scope`), prima dello stato e di nativeFlow, perché ha Bash e con Bash la misura non mostra vantaggio. Tolto `coordinatorPtcMcp`, diventato irraggiungibile. Corretta l'ultima frase di `readBudgetError`.
- `delivery.cjs`: `PTC_PROFILES` ammette i lettori senza Bash più Explore; ogni altro agent, anche sconosciuto o senza tipo, è negato.
- Tolti i due tool PTC dal frontmatter dei cinque profili con Bash.
- `ricerca-web-haiku` resta negato dal controllo proprio che esisteva già, quindi con il suo messaggio.

## Criteri
- c1: test (1). c2: test (3). c3: test (7). c4: test (9). c5: test (4), (5), (10), (11). c6: test (12). c7: test (8), non modificato. c8: sezioni sotto.

## Verifiche
- `node --test tests/ptc-mcp-policy.test.cjs tests/ptc-local-budget.test.cjs`: 52 superati, 0 falliti.
- `delivery.cjs plan`: rifiutato («File di controllo riservato all'orchestratore»); nel container gli hook del kit non sono installati. I test mirati sono stati lanciati direttamente.
- Crapper: primo giro con `enforcePtcMcp` a 16,7 perché provata solo in processi figli; aggiunti i test (13) e (14) nello stesso processo, ora nessuna funzione toccata a 10 o più.
- Mutator: al primo giro 7 sopravvissuti nel codice toccato, 6 eliminati con i test (13) e (14). Al secondo giro ha provato tutti i siti coperti dei due file: `policy.cjs` 107 eliminati e 88 sopravvissuti, `delivery.cjs` 42 e 36. Nelle funzioni toccate ne resta uno, equivalente; gli altri stanno in funzioni non toccate.
- Mutante equivalente f193535bec36: `return true` -> `false` in `enforcePtcMcp`. In non strict `enforceWorker` ritorna comunque per un tool fuori da `LEGACY_WORKER_TOOLS`; in strict la funzione ha già lanciato.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log 123a6a4e6d1d
