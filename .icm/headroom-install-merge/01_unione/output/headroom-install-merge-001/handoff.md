# Handoff worker 01_unione (REVIEW_ID 1d5a9f05-a524-4913-a885-32c1ca7a1e85)

## Esito
`node --test tests/repository-setup.test.cjs`: 28 test pass, 0 fail (circa 1 s). Mutator (--no-coverage) su repository-setup.cjs: 94 uccisi, 4 sopravvissuti, tutti proposti come equivalenti (sotto). Suite completa e crapper non eseguiti dal worker.

## Rosso osservato prima della correzione
- C1: `ENOTEMPTY: directory not empty, rename '<root>/.claude-routing-backups/repositories-*/0' -> '<root>/sub/headroom'` (uguale con ensureCaronteDir reale, verso `.caronte/.headroom`).
- C2: `Checkout Headroom non riconosciuto: <root>/sub/headroom` (stesso errore su C3 e C4).

## C1-C6 con prova
C1 test 1-2; C2 test 3; C3 test 4 e 5 (dati intatti, cartella creata rimossa); C4 test 6 (e collisione su secondo checkout con messaggio esatto); C5 test 7; C6 test 11.

## Azioni e motivi
- headroom-setup.cjs: `shared: ['workspace','config']`, export `repositorySpec`.
- repository-setup.cjs, logica da contratto: `mergeable`, `placeCheckout`, `rollback`, `assertNoCollision` (conflitto: `Conflitto <nome>: <voce> esiste già in <location>`), `moved` come record `{plan, created, entries}`.
- Divisione a comportamento invariato per CRAP: `gitEnv`, `normalizeUrl`, `validHead` (mantiene il controllo SHA-1 a 40 esadecimali), `findExclude`, `cloneArgs(spec, checkout, live, platform)`, `downloadError`, `downloadCheckout`, `collectExclusions`, `reportInstalled`, `appendEntries`. `applyRepositories` orchestra soltanto. Stessi messaggi, stesse chiamate git, stesso progress.
- Export in piu, per i test: `ignoreCheckouts`, `cloneArgs`, `gitEnv`. Rimossa la guardia `existsSync(folder)` in assertNoCollision (ridondante).
- Nota: nel ramo live (stderr ereditato) un clone fallito produce `Download X non riuscito: undefined`; comportamento preesistente, ora fissato da un test.
- Test: git env, GIT_DIR ereditato ignorato, cloneArgs (live/quiet/win32), inspect (URL equivalenti, origin assente o diverso, validate falso, HEAD assente, .git file, SHA-256), mergeable (vuota, mista, parziale, .git), progress esatto (ECC e Headroom, live), errori di download (ENOENT, stderr), rollback con due repository, tolleranza a percorsi spariti nel rollback e nella pulizia staging, esclusioni condivise, ignoreCheckouts (nuovo, aggiunta, duplicati, CRLF, vuoto, non regolare).

## Mutanti sopravvissuti, equivalenti proposti
- riga 13 `windowsHide: true -> false`: l'opzione e ignorata fuori da Windows (nessuna finestra su Linux).
- riga 37 `spec.shared ?? []` -> `||`: il valore e undefined o un array (sempre truthy), stesso risultato.
- riga 57 `installed ?? spec.revision` -> `||`: installed e null o una stringa SHA non vuota.
- riga 113 `exclusions.get(...) ?? []` -> `||`: get restituisce undefined o un array (truthy).

## Limiti
Nessuna rete; remote locali. Non toccati install.cjs, caronte-home.cjs, ecc-setup.cjs.

## Ripresa
Orchestratore: crapper, ricevuta di qualita, registrazione equivalenze, check di fase.
