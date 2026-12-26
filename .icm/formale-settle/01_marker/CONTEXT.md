# 01_marker - marker validati in light-path.cjs (R3b, T24 sui marker)

Run: `.icm/formale-settle/run.json` (runId `formale-settle-001`), base Git della revisione `4929374`.
Comandi dalla root. Fonte unica: `input/decisione.md` (PR 4), sezione «Fase 01_marker» e «Criteri».

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD con ub-mode. L'orchestratore, dopo la revisione del diff,
produce `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-settle/01_marker --base 4929374`)
e `output/quality.json` con ub-quality su `.claude/routing/light-path.cjs`:
`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs" --receipt .icm/formale-settle/01_marker .claude/routing/light-path.cjs`.

## File esatti
Leggere: `input/decisione.md`; in `.claude/routing/light-path.cjs` i simboli toccati (OWN_MARKS, transferOwner,
hasOwn, status, settle); `tests/light-path.test.cjs` (test «19 settle», «F11 …» e helper da spostare); `tests/helpers/formal-lab.cjs`
(knownDefect); `formal/lib/coverage.cjs` (validateProperties). Sola lettura: quality-receipt.cjs, icm.cjs, policy.json.
Scrivere solo: `.claude/routing/light-path.cjs`, `tests/light-path.test.cjs` (solo per togliere i test spostati),
`tests/light-path-settle.test.cjs` (nuovo), `tests/helpers/light-lab.cjs` (nuovo, aiuti comuni ai due file),
`tests/fixtures/formal/findings.json` (R3b
`corretto`), `formal/properties.json` (F11.casi.T24), `previous-files.json` (sidebarHashes: aggiungere l'hash
sha256 di light-path.cjs a `4929374`, `27589a77...c270c96`), handoff
`.icm/formale-settle/01_marker/output/formale-settle-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
`tests/formal-baseline-routing.test.cjs` non si modifica: è solo un test mirato da eseguire (resta in verify `--tests`;
non è fra gli outputs perché quality-receipt rifiuta output senza righe cambiate).

## Output condivisi con 02_prova
I file sopra sono dichiarati anche da 02_prova: policy.cjs nega una scrittura fuori dagli output della fase,
quindi vanno dichiarati qui. Il verify di 01 controlla solo ciò che 02 conserva (R3b corretto, T24 non vuoto,
messaggio dei marker, hash precedente, test verdi). Ordine di chiusura: check 01; gate e lavoro 02;
rigenerare review/quality di 01 sul codice finale e ricontrollare 01; poi review/quality e check di 02.

## File di test
I test «19 settle» e «F11 …» passano da `tests/light-path.test.cjs` a `tests/light-path-settle.test.cjs`, con gli
aiuti comuni in `tests/helpers/light-lab.cjs` (light-path.test.cjs dura circa 140 s e il mutator lo ripete per ogni
mutante). 
`tests/light-path.test.cjs` si esegue una volta a parte (nessun test tolto).
I titoli di F11 in `formal/properties.json` citano il file in cui il test si trova dopo lo spostamento.

## Processo
1. readMarker, MARKER_SHAPE, markerState come da decisione.md; transferOwner e hasOwn usano il marker valido.
2. Messaggio esatto «<id>/<nome>: marker malformato (<motivo>); il debito non è considerato chiuso.» in status.
3. Test: R3b; T24a (quattro marker, non JSON e campo errato); T24b (settled v2 di altro debito); superseded con
   by non UUID; v1 ben formato chiude con storica true. Con R3b `corretto` il test baseline gira davvero.
4. Test mirati: `node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs`; poi, una volta,
   `node --test tests/light-path.test.cjs`.

## Criteri di accettazione
Il verify di run.json esegue solo `quality-receipt.cjs check` (riesegue i test indicati e controlla gli sha degli
output, CRAP, mutanti e dryer). Gli altri punti li controlla l'orchestratore nella revisione del diff:
- handoff non vuoto; `validateProperties` reale `[]`; titoli di F11 presenti nei file citati;
- findings R3b `corretto`; F11.casi.T24 non vuoto; light-path.cjs contiene `marker malformato (` e
  `; il debito non è considerato chiuso.`; sidebarHashes con l'hash precedente di light-path.cjs;
- `node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs` exit 0, fail/cancelled/skipped/todo 0; `node --test tests/light-path.test.cjs` exit 0
  a parte, e il totale dei test dei tre file non scende (nessun test tolto);
- `node .claude/routing/quality-receipt.cjs check .icm/formale-settle/01_marker --tests tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs` exit 0
  (verify della fase; CRAP < 10, mutanti sopravvissuti motivati, coppie dryer motivate).

## Casi limite
Fixture in directory temporanee, `cpSync` con `dereference: true` (root con symlink per il mutator).
Ambiente dei figli senza `NODE_TEST_CONTEXT` e `CARONTE_*`. La chiusura registrata resta storica (test 19).

## Criterio di arresto
Fermarsi quando i test mirati passano. Verify (dopo quality/review dell'orchestratore):
`node .claude/routing/quality-receipt.cjs check .icm/formale-settle/01_marker --tests tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs`.
Non eseguire `icm.cjs check` né la suite completa.
