# Handoff 09_symlink_windows
- c1: tests/ptc-local.test.cjs, test E_PATH_DENIED: skip con motivo esplicito se symlink EPERM (helper symlinksAllowed).
- c2: tests/ptc-local-mutants.test.cjs, due test (normalizeInput e secure; dirEntries/...): stesso skip.
- Asserzioni e tools/ptc-local invariati. L'helper rimuove la propria cartella temporanea.
