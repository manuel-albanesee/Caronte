# Handoff 06_cli_opt_in

## File toccati
- isolate-cli.cjs (nuovo): status, probe, enable, disable, run
- caronte.cjs: dispatcher `isolate` e usage
- tests/isolate-cli.test.cjs (nuovo, 17 test)

## Test mirati
`node --test tests/isolate-cli.test.cjs tests/isolation.test.cjs tests/isolation-wiring.test.cjs tests/isolated-delivery.test.cjs`: 70 test, 67 pass, 0 fail, 3 skipped.
`delivery.cjs check <REVIEW_ID>`: risposta "Nessun test mirato autorizzato per questo piano" (nessuna ricevuta prodotta; da verificare dall'orchestratore).

## Scelte
- Codici di uscita: 0 ok, 1 fallito, 64 uso errato, 65 spec non valida, 78 BLOCCATO.
- Backend `fake` ammesso solo con `--allow-simulated`; scrive anche CARONTE_ISOLATION_ALLOW_FAKE=1; status lo marca "NON attestato". enable scrive/rimuove solo le 4 chiavi CARONTE_ISOLATION*, disable le rimuove (e toglie `env` se vuoto).
- Backup come install.cjs in `.claude-routing-backups/<ts>-<pid>-isolate/`; nessun backup se nulla cambia (idempotente).
- enable richiede probe riuscito; modulo = isolated-delivery.cjs del checkout (assoluto).
- run: spec con sole chiavi tools, command, args, cwd, timeoutMs; command nome semplice (no percorsi) e presente in tools, altrimenti 78; cwd relativo validato con validateRelPath, senza link/junction; backend e policy solo dal settings, mai dalla spec; env host minimo (PATH, SystemRoot, TEMP); esecuzione tramite confinedSpawnSync (spawn con array, no shell).
- run con isolamento non attivo = BLOCCATO 78, mai esecuzione non confinata.

## Non attestato
- Backend reali sandlock/mxc assenti su questo host: probe provati solo con backend iniettati.
- Esecuzione reale confinata (gli adapter reali restituiscono run-non-attestato) e canale Claude reale.
- run non testato end-to-end col runner reale: nei test confinedSpawnSync e iniettato.
