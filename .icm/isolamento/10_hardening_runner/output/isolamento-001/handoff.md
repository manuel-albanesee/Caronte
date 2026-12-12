# Handoff fase 10_hardening_runner (versione parziale, in aggiornamento)

## File modificati
- isolation.cjs: verifyScope con allow vuoto = ogni modifica e violazione (fix 4); minimalEnv rifiuta in extra NODE_OPTIONS, PATH, GIT_*, LD_*, DYLD_* (fix 6, case-insensitive); backend fake espone attested:false, simulated:true.
- isolated-delivery.cjs: allowFake solo da opts.allowFake===true o da .claude/settings.local.json del progetto (CLAUDE_PROJECT_DIR, opts.projectDir, opts.cwd), mai dall'env ereditato; confinedSpawnSync propaga attested/simulated (fix 3).
- isolate-cli.cjs: chiave CARONTE_ISOLATION_MODULE_SHA256 (enable la scrive con moduleDigest, status segnala divergenza e modulo nel repo, disable la rimuove); enable rifiuta modulo nel repo; tools da settings (CARONTE_ISOLATION_TOOLS, default node,git), non piu dalla spec; comando risolto in percorso assoluto dal PATH host fuori dal repo (mai cwd); run passa allowFake da settings; writeSettings con tmp random flag wx, backup 0600, rilettura prima del rename; realpath.native (fix 1,3,5,7,8).
- isolation-sandbox.cjs: UNC rifiutati, out/output dentro il repo rifiutati (fix 8).

## Scelte
- Il guard non inoltra allowFake: confinedSpawnSync legge da solo i settings del progetto.
- La chiave tools esce da SPEC_KEYS: una spec con "tools" e rifiutata (65).
- exportCommit resta su inAllow (allow vuoto = tutto).
- delivery.cjs/icm.cjs fuori perimetro: la marcatura "simulated" delle ricevute resta all'orchestratore (il risultato espone simulated:true).

## Firme cambiate
- verifyScope: allow vuoto non e piu permissivo. spec di isolate run: senza `tools`. confinedSpawnSync: opts.allowFake.

## Residui
- Test: vedi aggiornamento sotto.
