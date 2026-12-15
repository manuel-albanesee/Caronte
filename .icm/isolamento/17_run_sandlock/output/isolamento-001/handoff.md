# Handoff 17_run_sandlock

## Diff in sintesi
- isolation.cjs: `createSandlockAdapter().run` esegue davvero il comando. Nuovi helper `underPath`, `sandlockPathProblem`, `buildSandlockArgv`.
  - Richiama il probe: se bloccato non c'e' spawn.
  - argv a array: `run --clean-env -r.. -w.. -m -P -t --env K=V -- cmd args`. Nessun `--net-allow` e nessun `--allow-degraded`. Il binario viene dall'adapter.
  - Scrittura solo su cwd e sulla TEMP privata. Lettura di sistema piu' visibleRoots e directory del binario.
  - Rifiuto con `spec-non-valida` per percorsi relativi, inesistenti, che iniziano per `-`, `.git`, `/etc`, HOME e `~/.claude`.
  - Esiti OK, FALLITO, TIMEOUT, ANNULLATO e OUTPUT_LIMIT come nel fake. Timer host = timeoutMs + 500 ms. `cancel` e pulizia TEMP come nel fake.
  - OK e FALLITO hanno `attested:true, simulated:false, backend:'sandlock', sandlockVersion`.
  - Se stderr contiene "confinement failed" o "sandlock child:" senza stdout, o lo spawn fallisce, restituisce BLOCCATO `confinamento-fallito` (phase spawn).
  - mxc resta `run-non-attestato`. `isolated-delivery.cjs` non e' toccato.
- Nota: se la specifica ha il comando relativo (es. `node`), la sua directory non viene aggiunta in lettura. Solo i comandi assoluti fuori da /usr aggiungono la propria directory.

## Test modificati o aggiunti (tests/isolation.test.cjs)
- Modificato: "V01 adapter reali..." (sandlock senza binario => backend-mancante, mxc => run-non-attestato).
- Aggiunti 9 test: argv, TEMP privata, spec non valida, env vietato, FALLITO, confinamento fallito, probe bloccato senza spawn, timeout e cancel, integrazione reale con skip motivato su Windows.
- isolate-cli, isolation-wiring e isolated-delivery: nessuna modifica necessaria. I test restano verdi, perche' i sandlock reali sono bloccati dal probe su Windows.

## Verifica
node --test dei 4 file su Windows: 118 test, 112 pass, 0 fail, 6 skip. Integrazione reale: skip "piattaforma win32", da eseguire in WSL.
