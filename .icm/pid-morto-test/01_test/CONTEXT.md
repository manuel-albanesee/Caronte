# Fase 01_test: pid mai assegnabile al posto di un pid finito

Comandi dalla root. Decisione (decisione-opus, base Git `74f4faa`): [../input/decisione.md](../input/decisione.md), criteri 1-5. Dove questo contratto è più preciso, vale il contratto.

## Obiettivo
Su Windows il pid di un processo appena finito viene riassegnato: `isDead` lo vede vivo e due test di `tests/grant-state.test.cjs` falliscono con `FV_BUSY`. Si sostituisce quel pid con `2147483646`, che non può esistere (oltre `pid_max` di Linux, non multiplo di 4 su Windows).

## Input
- [../input/decisione.md](../input/decisione.md): righe esatte e criteri.
- [../../../.claude/routing/state.cjs](../../../.claude/routing/state.cjs) e [../../../tools/ub-quality/bail-runner.cjs](../../../tools/ub-quality/bail-runner.cjs), in sola lettura: come si decide che un pid è morto.

## Output (uniche scritture ammesse)
Worker `implementazione-haiku` (classe `sviluppo`):
- `tests/grant-state.test.cjs`, riga 17: `const DEAD = 2147483646; // pid mai assegnabile: oltre pid_max di Linux (4194304), non multiplo di 4 su Windows`
- `tests/ub-runners-python.test.cjs`, riga 130: `function deadPid() { return 2147483646; }` con lo stesso commento; inoltre va tolta la riga 6 `const { spawnSync } = require('node:child_process');`, rimasta inutile (eslint no-unused-vars, job lint della CI).
- A fine fase: `.icm/pid-morto-test/01_test/output/pid-morto-test-001/handoff.md`.

Nessun altro file fuori da `.icm/`: niente codice di produzione, niente `CHANGELOG.md`. In `grant-state` l'import di `spawnSync` resta (serve ad altri test). Titoli, righe `assert.` e test con figli veri restano identici.

## Test mirati
`node --test tests/grant-state.test.cjs` (circa 5 s) e `node --test tests/ub-runners-python.test.cjs`. Il worker esegue solo questi.

## Qualità ub-mode
Crapper e mutator esenti: cambiano solo due costanti in file di test, nessun codice di produzione. La prova di efficacia è la simulazione della verifica sulla versione `74f4faa`. La riga `Dryer:` va comunque nell'handoff.

## Handoff
Almeno 200 caratteri: azioni e motivi (Keep a Log), comandi di test con esito e riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Verifica (manifest)
`node -e <script>` in `.icm/pid-morto-test/run.json`, solo Linux, timeout 600000 ms, circa 30 s, processi `node --test` in sequenza con TAP. Una sola cartella temporanea, sempre rimossa: contiene il preload di simulazione (`kill(pid,0)` riuscito sotto 4194304, `/proc/<pid>/stat` assente, passato con `NODE_OPTIONS=--require`) e una copia di `.claude`, `tests`, `tools` e dei file `.cjs`/`.json` della root con i due test di `74f4faa`. Fallisce se:
- un file fuori da `.icm/` diverso dai due test differisce da `74f4faa` (anche non tracciato);
- resta `spawnSync(process.execPath, ['-e', '']).pid` o manca `2147483646` (criterio 1);
- rispetto a `74f4faa` cambia più della sola riga del pid (in `ub-runners-python`: più della riga del pid e della sola riga di import di `spawnSync`, che deve sparire), la riga nuova non è quella della decisione, si aggiunge più di una riga di commento, o cambiano titoli e righe `assert.` (criterio 2);
- `grant-state` non è 67 su 67, oppure `ub-runners-python` è rosso o ha totale o saltati diversi da `74f4faa` (criterio 3);
- con la simulazione in `grant-state` non falliscono esattamente i 2 test con pid vero, o sulla copia `74f4faa` non ne falliscono 7 compresi i due della CI (criterio 4);
- con la simulazione un test `cleanStale` non è verde, o sulla copia `74f4faa` nessuno fallisce (criterio 5);
- l'handoff manca o è sotto 200 caratteri.
