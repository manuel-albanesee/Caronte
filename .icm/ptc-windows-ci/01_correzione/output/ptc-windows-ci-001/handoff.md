# Handoff 01_correzione (ptc-windows-ci-001)

## Causa
- autocrlf: `writeCopy` in `tools/ptc-bench/real-cases.cjs` usa `git archive`. Con `core.autocrlf=true` (default di Git per Windows) Git converte LF in CRLF e la copia non è identica byte per byte, quindi gli oracoli R1-R5 divergono (a.cjs 6 byte invece di 5).
- chdir: lo stub `rmroot` in `tests/ptc-bench-v3-live.test.cjs` rimuoveva la propria cwd. Su Windows la cartella corrente di un processo non si può rimuovere.

## Correzione
- `writeCopy` chiama `git -c core.autocrlf=false -c core.eol=lf archive ...`; esclusioni invariate.
- Nuovo test in `tests/ptc-bench-real-cases.test.cjs`: imposta `GIT_CONFIG_GLOBAL` su un file temporaneo con `autocrlf = true`, chiama `writeCopy` e confronta byte per byte a.cjs, c.cjs e x/z.cjs con il contenuto LF atteso. Ripristina l'ambiente nel `finally` (variabile eliminata se assente). Senza la correzione fallisce.
- Stub `rmroot`: salva la cwd, `process.chdir(os.tmpdir())`, poi `rmSync` della cartella salvata.

## Esiti
- Test mirati (eseguiti dall'orchestratore): test nuovo rosso senza la correzione (11 pass, 1 fail); poi 51/51 con ambiente normale e 51/51 con GIT_CONFIG_GLOBAL autocrlf=true.
- crapper: massimo 5.0.
- mutator su writeCopy: 1 ucciso, 0 sopravvissuti.
- Windows: l'esito su Windows si vede solo nella CI (windows-latest).
