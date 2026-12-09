# Handoff 01_nucleo (isolamento-001)

Esito: `isolation.cjs` e `tests/isolation.test.cjs` implementati. Test mirato verde via `delivery check` (REVIEW_ID ac48e8b3-0631-43b4-a248-3e7a2e90986a, ricevuta in `.git/claude-routing-work/<id>/test.json`). Suite completa non eseguita (spetta all'orchestratore).

## API esportate (isolation.cjs)
- Costanti: `SCHEMA_VERSION`, `OUTPUT_LIMIT` (2 MiB), `EXIT` {OK 0, FAILED 1, BLOCCATO 78, TIMEOUT 124, OUTPUT_LIMIT 125, CANCELLED 130}.
- Percorsi/Git: `validateRelPath(p)` (null o motivo), `exportCommit(repoRoot, rev, destDir, {allow})` -> {commit, tree, files}.
- Digest/scope: `digestTree(dir)`, `verifyScope(base, cand, allowedWrite)` -> {ok, added, modified, deleted, violations}, `canonicalJson`.
- Manifesto: `buildManifest({...})`.
- Ambiente/stato: `minimalEnv(allow, extra, {parentEnv, tmpDir})`, `newAttemptId()`, `statePaths(baseDir, runId, attemptId)`, `writeState(file, obj)` (0600), `killTree(child)`.
- Launcher: `probe(policy, backend)`, `run(spec, backend, policy)` (async), `cancel(runId, attemptId)`, `blocked(...)`.
- Adapter: `createSandlockAdapter({bin})`, `createMxcAdapter({bin})` (solo probe reale, run sempre BLOCCATO `run-non-attestato`), `createFakeBackend({available, probeOk, simulateFs})` (solo test).

## Test
19 test, 18 pass, 1 skip (V07 symlink nel candidato: symlink non creabile senza privilegi su questo host Windows; capacita non attestata). Copertura: V01, V06, V07, V08, RNF-01 (controllo non confinato vede file e variabile fittizi, figlio nel fake no).

## Limiti e assunzioni
- Il confinamento FS del backend fake e simulato da un guard `--require` su `fs` (solo letture, solo processi Node): prova la differenza di misura P0, NON e isolamento reale.
- Sandlock/MXC: probe non provato su binari reali; run reale non attestato (P1 aperto).
- Nomi riservati Windows verificati a livello di `validateRelPath` (git su Windows rifiuta gia `aux.txt` nell'indice). Collisioni case-insensitive provate con `--cacheinfo`.
- Mode 0600 dello stato verificato solo su POSIX; su Windows solo diagnostica.
- `activeRuns` e in-process: cancel funziona nello stesso processo del launcher; un cancel cross-processo non e coperto.
- Stima del limite output: il totale stdout+stderr e limitato a 2 MiB, l'eccedenza scartata e il processo terminato.
- Fuori scope non toccati: P4-P7, CLI `caronte isolate`, moduli esistenti.
