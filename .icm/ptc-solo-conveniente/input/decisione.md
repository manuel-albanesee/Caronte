# Decisione (decisione-opus) con integrazioni dell'orchestratore. Base Git: a5e3d1c

D1 Coordinatore: ptc_run SEMPRE negato, anche in nativeFlow e senza stato di sessione. In coordinatorPre (policy.cjs) subito dopo `if (event.agent_id) return;`, prima di readState. Reason `ptc_scope`. Testo esatto:
`Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio. Delega l'aggregazione (icm_summary, file_stats, multi_grep) a ricerca-haiku (ROUTING: ricerca) oppure usa Read, Grep o Glob.`
coordinatorPtcMcp e la voce in COORDINATOR_CHECKS si eliminano (codice morto). Restano pendingPtcRuns e coordinatorBash (il CLI resta generale). ptc_validate non e' intercettato dal matcher: invariato. settings.routing.example.json invariato.

D2 Worker (delivery.cjs): PTC_PROFILES derivata da readingProfiles senza ricerca-web-haiku, piu' Explore. In enforcePtcMcp dopo il controllo strict:
`Strumento PTC riservato agli agent di sola lettura senza Bash: negato a <agent_type> (<tool>).`
Agent sconosciuti negati. ptc_validate stesso criterio. Tolti `mcp__ptc__ptc_run, mcp__ptc__ptc_validate` dal frontmatter di: implementazione-haiku, implementazione-sonnet, ecc-tdd-guide, ecc-build-error-resolver, ecc-java-build-resolver.

D3 Server (ptc-mcp-server.cjs): unica fonte `MCP_RECIPES = Object.freeze(['icm_summary','file_stats','multi_grep'])`, esportata. Vale per ptc_run e ptc_validate. Ordine: plan non stringa/vuoto -> E_SCHEMA; JSON rotto -> passa a runPlan (E_SCHEMA attuale); operazione su handle con ptc_run -> come oggi; oggetto con recipe ammessa -> esegue, anche store:true; tutto il resto (altre ricette, piani {version,steps}, array, scalari) -> E_SCOPE. CLI e runPlan invariati. Messaggio esatto:
`operazione non ammessa via MCP: solo le ricette icm_summary, file_stats, multi_grep (vantaggio misurato); per il resto usa Read, Grep o Glob`

D4 RUN_DESC descrive solo le ricette ammesse (runDescription mantiene la firma). Preambolo: `Aggrega file locali in sola lettura, una chiamata, solo il risultato. Solo per: stato run ICM (icm_summary), byte e righe di piu file (file_stats), piu regex su piu file (multi_grep); altre ricette e piani liberi sono rifiutati (E_SCOPE). Per un lookup singolo usa Read o Grep. plan e una stringa JSON: {"recipe":"multi_grep","patterns":["TODO","FIXME"],"glob":"src/**/*.ts"}.` poi `Ricette:` e `Diagnosi: ptc_validate.`
VALIDATE_DESC: `Valida senza eseguire una ricetta ammessa da ptc_run (icm_summary, file_stats, multi_grep): {"valid":true} oppure un errore. Solo per debug.`
readBudgetError, ultima frase: `Il coordinatore non usa mcp__ptc__ptc_run: per aggregazioni (icm_summary, file_stats, multi_grep) delega a un agent di sola lettura.`

D5bis Banco (integrazione): tools/ptc-bench/live-v3.cjs misura la variante C con `claude -p` nel thread principale senza Bash, in un progetto temporaneo col kit installato: con D1 l'hook coordinator-budget negherebbe ptc_run e il banco non potrebbe piu' misurare. Nel solo progetto temporaneo del banco, dopo l'installazione, si toglie `mcp__ptc__ptc_run` dal matcher di coordinator-budget in .claude/settings.local.json. Nessuna variabile d'ambiente o scappatoia nel kit distribuito.

D6 Test esistenti: riscritti sul nuovo comportamento con asserzioni almeno altrettanto forti, mai saltati.
- ptc-mcp-policy: (1) deny ptc_scope anche con reads 0, con nativeFlow e senza stato; (3) addebito dei record provato con CLI via Bash e con Read; (7) ptcRun deny ptc_scope, reads 2, nessun additionalContext; (9) /non usa mcp__ptc__ptc_run/ e assenza di «Per fan-out»; nuovo: tabella agent x tool (ammessi ricerca-haiku, Explore, decisione-opus, 4 reviewer ecc; negati 5 profili con Bash, ricerca-web-haiku, general-purpose, plugin:x), strict nega tutti, nessun frontmatter con Bash contiene mcp__ptc__.
- ptc-run-desc: ammesse presenti e non ammesse assenti; niente "version":1; presente E_SCOPE; l'esempio passa ptc_validate del server.
- ptc-mcp-schema: multi_grep al posto di grep_rank; BYTES_BEFORE abbassato al nuovo misurato (margine piccolo).
- ptc-adoption (b): file_headers( assente dalla descrizione.
- ptc-mcp-server: RECIPE da grep_rank a multi_grep; i piani liberi via MCP danno E_SCOPE; equivalenti su ricetta ammessa confrontati con runPlan; ogni ricetta fuori lista E_SCOPE via run e validate; JSON rotto E_SCHEMA.
