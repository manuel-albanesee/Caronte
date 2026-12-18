# Handoff 09_mut_ubq

File: tests/mutants-ubq.test.cjs (nuovo, autonomo, mkdtemp, nessun symlink).

Mutanti e test che li uccide:
- 102 `||` -> `&&`: test findShell con solo PATH e solo Path.
- 103 `delete !`: test findShell con cartelle system32 (scartate) e caso solo-system32 (null).
- 105 `||` -> `&&`: test findShell senza ProgramFiles (default) e con ProgramFiles custom.
- 122 `||` -> `&&`: EPERM solo su error.code e solo su stderr stampano l'hint.
- 134 `===` -> `!==`: test stdio (mutator pipe, altri inherit).
- 136 `===` -> `!==` e `&&` -> `||`: stderr riemesso solo se stringa non vuota.
- 139 `&&` -> `||`: EPERM su crapper/dryer e mutator senza EPERM non stampano l'hint.

Equivalenti: nessuno individuato.
Non verificato localmente: esecuzione dei test (hook ha bloccato node --test al worker); lo esegue il check.
