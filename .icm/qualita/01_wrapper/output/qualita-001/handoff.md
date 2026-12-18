# Handoff 01_wrapper

- c1: su win32 ogni tool parte con sh (PATH, poi Program Files\Git\bin\sh.exe, usr\bin\sh.exe) sullo script <toolsDir>/<tool>/<tool>; senza shell errore e status 1; spawn error o status null stampano il motivo e danno status 1. Test: win32 usa sh, senza shell, spawn error.
- c2: --run esegue sempre crapper, dryer, mutator (status = massimo); --test-command inoltrato solo al mutator con NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"; hint EPERM sui symlink; .metrics/ e target/mutation-workers/ in .gitignore.
- File: tools/ub-quality/ub-quality.cjs, tests/ub-quality.test.cjs, .gitignore.
- Non verificato: esecuzione reale dei tool su Windows; fase rossa dei test non osservata (hook limita i comandi al solo check).
