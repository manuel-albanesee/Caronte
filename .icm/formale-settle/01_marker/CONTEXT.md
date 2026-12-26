# 01_marker - marker validati in light-path.cjs (R3b, T24 sui marker)

Run: `.icm/formale-settle/run.json` (runId `formale-settle-001`), base Git della revisione `4929374`.
Comandi dalla root. Fonte unica: `input/decisione.md` (PR 4), sezione «Fase 01_marker» e «Criteri».

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD con ub-mode. L'orchestratore, dopo la revisione del diff,
produce `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-settle/01_marker --base 4929374`)
e `output/quality.json` con ub-quality su `.claude/routing/light-path.cjs`:
`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs" --receipt .icm/formale-settle/01_marker .claude/routing/light-path.cjs`.

## File esatti
Leggere: `input/decisione.md`; in `.claude/routing/light-path.cjs` i simboli toccati (OWN_MARKS, transferOwner,
hasOwn, status, settle); `tests/light-path.test.cjs` (test «19 settle» e helper); `tests/helpers/formal-lab.cjs`
(knownDefect); `formal/lib/coverage.cjs` (validateProperties). Sola lettura: quality-receipt.cjs, icm.cjs, policy.json.
Scrivere solo: `.claude/routing/light-path.cjs`, `tests/light-path.test.cjs`,
`tests/formal-baseline-routing.test.cjs` (solo se serve per R3b), `tests/fixtures/formal/findings.json` (R3b
`corretto`), `formal/properties.json` (F11.casi.T24), `previous-files.json` (sidebarHashes: aggiungere l'hash
sha256 di light-path.cjs a `4929374`, `27589a77...c270c96`), handoff
`.icm/formale-settle/01_marker/output/formale-settle-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## Output condivisi con 02_prova
I file sopra sono dichiarati anche da 02_prova: policy.cjs nega una scrittura fuori dagli output della fase,
quindi vanno dichiarati qui. Il verify di 01 controlla solo ciò che 02 conserva (R3b corretto, T24 non vuoto,
messaggio dei marker, hash precedente, test verdi). Ordine di chiusura: check 01; gate e lavoro 02;
rigenerare review/quality di 01 sul codice finale e ricontrollare 01; poi review/quality e check di 02.

## Processo
1. readMarker, MARKER_SHAPE, markerState come da decisione.md; transferOwner e hasOwn usano il marker valido.
2. Messaggio esatto «<id>/<nome>: marker malformato (<motivo>); il debito non è considerato chiuso.» in status.
3. Test: R3b; T24a (quattro marker, non JSON e campo errato); T24b (settled v2 di altro debito); superseded con
   by non UUID; v1 ben formato chiude con storica true. Con R3b `corretto` il test baseline gira davvero.
4. Test mirati: `node --test tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs` (oggi 91 pass).

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; `validateProperties` reale `[]`; titoli di F11 presenti nei file citati;
- findings R3b `corretto`; F11.casi.T24 non vuoto; light-path.cjs contiene `marker malformato (` e
  `; il debito non è considerato chiuso.`; sidebarHashes con l'hash precedente di light-path.cjs;
- tap sui due test: exit 0, fail/cancelled/skipped/todo 0, pass >= 92;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-settle/01_marker --tests tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs` exit 0
  (CRAP < 10, mutanti sopravvissuti motivati, coppie dryer motivate).

## Casi limite
Fixture in directory temporanee, `cpSync` con `dereference: true` (root con symlink per il mutator).
Ambiente dei figli senza `NODE_TEST_CONTEXT` e `CARONTE_*`. La chiusura registrata resta storica (test 19).

## Criterio di arresto
Fermarsi quando i test mirati passano. Verify completo (dopo quality/review dell'orchestratore, circa 5 min):
`node -e "const s=require('./.icm/formale-settle/run.json').stages[0];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`.
Non eseguire `icm.cjs check` né la suite completa.
