# Decisione PR 3 (decisione-opus, 26/12/2026): verifica delle PR 24 e 26 con il gate
Solo test, fixture e formal/properties.json; nessun codice di produzione. Una fase ICM.
Base storica: a5e3d1c (prima della PR 24). Chiude T12 (F04) e T01 (F09).
## File
1. tests/formal-f04-t12-ptc-entrypoints.test.cjs
2. tests/formal-f09-t01-brief-matrix.test.cjs
3. tests/fixtures/formal/f09-t01-generate.cjs: esporta ROWS ed evaluate(kitDir, row); CLI --kit <dir> --out <file>
4. tests/fixtures/formal/f09-t01-decisions.json: generato, mai scritto a mano
5. formal/properties.json
## T12
Piano P_IN = {"recipe":"multi_grep","patterns":["CANARINO_T12"],"glob":"data/**/*.txt"} su fixture temporanea; P_OUT = ricetta fuori da MCP_RECIPES (es. grep_rank).
- «F04 T12: piano in ambito, CLI e MCP ptc_run danno lo stesso stdout; ptc_validate non legge i dati»: CLI con spawnSync(process.execPath,[tools/ptc-local/ptc-local.cjs,...]) senza shell; ptc_run via createSession({root})/dispatch come in tests/ptc-mcp-server.test.cjs; stdout uguali con il conteggio; ptc_validate valid true, senza CANARINO_T12, risposta identica dopo la cancellazione del file dati.
- «F04 T12: piano fuori ambito, il CLI lo esegue, MCP run e validate danno E_SCOPE».
- «F04 T12: in strict il diniego del worker è identico per ogni piano, per run e validate, in processo e via hook»: piani {P_IN, P_OUT, {"handle":"x","op":"get"}, testo non JSON, nessun piano} x {ptc_run, ptc_validate} x {ricerca-haiku, Explore, decisione-opus}; enforceWorker con isolamento strict; messaggio esatto «Modalità isolata: il runner PTC legge la root reale, non la copia del worker; strumento negato (<tool>).»; in più 2 lanci veri di .claude/hooks/enforce-worker.cjs con permissionDecision deny. Modello degli helper: tests/ptc-mcp-policy.test.cjs righe 1-60 e 61-179.
## T01
ROWS con {id, ingresso, evento, env, stato}. Ingressi: E = enforceWorker (eccezione = deny); V = validate(event, root, env) di .claude/hooks/validate-agent-brief.cjs (nel codice attuale anche hookOutput deve dare la stessa decisione; un solo systemMessage non è un deny); B = run(event, env) di coordinator-budget. Ogni riga usa un progetto temporaneo con git init e policy.json del kit valutato; ambiente ripulito da CARONTE_*/CLAUDE_*.
Righe minime:
- E: {ricerca-haiku, Explore, decisione-opus, implementazione-sonnet, implementazione-haiku, ecc-tdd-guide, ecc-build-error-resolver, ecc-java-build-resolver, ricerca-web-haiku, general-purpose} x {ptc_run, ptc_validate}; ricerca-haiku in strict x 2; mcp__ptc__altro.
- B: ptc_run con reads 0, ptc_validate, Read.
- V: valido per ricerca-haiku con FSR_SKIP; senza VERIFICA; sezioni fuori ordine; ECC completo con general-purpose senza REVIEW_ID ed Explore; ricerca-web-haiku in lettura e con CAPABILITY: write; architetto-icm con CAPABILITY: icm e ICM_RUN inesistente, poi con classe ROUTING sbagliata; scrittura senza ICM_RUN né LAVORO_LEGGERO; ICM_SKIP; catena-icm; ECC_TOOLS assente senza FSR_SKIP; ECC_TOOLS [] con FSR_SKIP; metadati dentro un blocco di codice.
I verdetti li fissa la base, non si scelgono. Fixture {"base":"a5e3d1c","righe":[{id,ingresso,decisione,motivo}]}.
Generazione: git worktree della base in una directory temporanea, poi generate --kit <dir> --out <file>, poi rimozione. Il generatore rifiuta un kit con HEAD diverso da a5e3d1c e un deny nato da TypeError, ReferenceError o ENOENT.
Test:
- «F09 T01: nessun diniego della base diventa permesso» (nessuna eccezione ammessa);
- «F09 T01: ogni permesso della base revocato ora è elencato con motivo»: lista REVOCATI nel test, non nella fixture; attesi i tipi E con Bash («PR 24: PTC solo ai lettori senza Bash») e B ptc_run («PR 24: ptc_scope»); solo voci osservate;
- «F09 T01: ogni voce di REVOCATI è osservata davvero»;
- «F09 T01: la fixture non è vuota e corrisponde alle righe»: base, id unici, stessi id di ROWS, almeno un allow e un deny per ingresso;
- «F09 T01: il comparatore segnala un diniego diventato permesso sintetico».
## properties.json
F04.casi.T12 cita i tre test T12; F09.casi.T01 i cinque T01; senza "difetto"; T30 invariato; T10, T11, T19, T21, T22 restano vuoti.
## Criteri
Test sotto 5 s, validi su Windows (process.execPath, path.join, realpathSync.native sulla temporanea); nessun file di produzione nel diff; node formal/gate.cjs --property F04,F09 exit 0 senza «T12 senza test» né «T01 senza test»; i test T01 non richiedono la base Git a runtime.
Qualità: tutto sta in tests/, quindi crapper e mutator non si applicano (motivo: nessun codice di produzione).
