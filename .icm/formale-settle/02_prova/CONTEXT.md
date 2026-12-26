# 02_prova - settle con vera prova di qualità (R3a, T23, T24, T26)

Run: `.icm/formale-settle/run.json` (runId `formale-settle-001`), base Git della revisione `4929374`.
Dipende da 01_marker (check valido). Comandi dalla root. Fonte unica: `input/decisione.md` (PR 4),
sezione «Fase 02_prova» e «Criteri».

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD con ub-mode. L'orchestratore, dopo la revisione del diff,
produce `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-settle/02_prova --base 4929374`)
e `output/quality.json`:
`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs" --receipt .icm/formale-settle/02_prova .claude/routing/light-path.cjs`.
Poi rigenera review/quality di 01_marker e ricontrolla 01 prima del check di 02 (01 decade quando 02 scrive).

## File esatti
Leggere: `input/decisione.md`; handoff di 01_marker; in `.claude/routing/light-path.cjs` settle, status,
CHECK_MARK, receiptOf e i simboli di 01; in `.claude/routing/quality-receipt.cjs` solo l'export `check` e i
motivi di rifiuto; in `.claude/routing/icm.cjs` la validazione della ricevuta; `tests/light-path-settle.test.cjs`
(test «19 settle», «F11 …») e `tests/helpers/light-lab.cjs`; in `tests/light-path.test.cjs` «verify senza», «ricevuta assente». Sola lettura: quality-receipt.cjs, icm.cjs, policy.json.
Scrivere solo: gli stessi file di 01_marker (light-path.cjs, tests/light-path.test.cjs,
tests/light-path-settle.test.cjs, tests/helpers/light-lab.cjs,
findings.json, properties.json, previous-files.json) più `.claude/routing/CONSEGNA.md` (punto sul debito, testo esatto di decisione.md; in
sidebarHashes l'hash di `4929374`, `c7d4896a...316f3fe`) e l'handoff
`.icm/formale-settle/02_prova/output/formale-settle-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
`tests/formal-baseline-routing.test.cjs` non si modifica: è solo un test mirato da eseguire (resta in verify `--tests`;
non è fra gli outputs perché quality-receipt rifiuta output senza righe cambiate).

## File di test
I test «19 settle» e «F11 …» stanno in `tests/light-path-settle.test.cjs` (spostati in 01_marker da
`tests/light-path.test.cjs`), con gli aiuti comuni in `tests/helpers/light-lab.cjs`; i test nuovi di questa fase
vanno in `tests/light-path-settle.test.cjs`.
`tests/light-path.test.cjs` si esegue una volta a parte (nessun test tolto).

## Processo
1. Rimuovere la via CHECK_MARK/receiptOf; `_deps = {check: qr.check}` esportato, sostituibile solo dai test.
2. settle nell'ordine di decisione.md, controlli economici prima e `_deps.check` per ultimo; salvare settled v2
   con buildProof; proofCurrent solo diagnostico in status.
3. Messaggi esatti di decisione.md, tutti terminati da `; il debito resta aperto.`.
4. Test: T23/R3a, T24c, T24d, T24e, file fuori dagli output, test assenti, T26 (close e settle). I test
   «19 settle» creano quality.json e review.json nella fixture e iniettano `_deps.check`; asserzioni invariate.
5. findings R3a e R3b `corretto`; F11.casi T23, T24, T26 con i test nuovi; T22, T25, T32 vuoti.
6. Test mirati: `node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs`; poi, una volta,
   `node --test tests/light-path.test.cjs`.

## Criteri di accettazione
Il verify di run.json esegue solo `quality-receipt.cjs check` (riesegue i test indicati e controlla gli sha degli
output, CRAP, mutanti e dryer). Gli altri punti li controlla l'orchestratore nella revisione del diff:
- handoff non vuoto; `validateProperties` reale `[]`; titoli di F11 presenti nei file citati;
- R3a e R3b `corretto`; F11 T23/T24/T26 non vuoti, T22/T25/T32 vuoti; sidebarHashes con gli hash precedenti
  di light-path.cjs e CONSEGNA.md; light-path.cjs contiene `marker malformato (`, `; il debito resta aperto.`,
  `_deps`; CONSEGNA.md contiene «settle riesegue il controllo di qualità sulla directory di fase», «Il testo del
  comando non vale come prova.», «Un marker malformato non chiude il debito.»;
- `node --test tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs` exit 0, fail/cancelled/skipped/todo 0; `node --test tests/light-path.test.cjs` exit 0
  a parte, e il totale dei test dei tre file non scende (nessun test tolto);
- `node .claude/routing/quality-receipt.cjs check .icm/formale-settle/02_prova --tests tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs` exit 0
  (verify della fase).

## Casi limite
Un verify che stampa «quality-receipt.cjs check» ed esce 0 non chiude (T23). Fixture temporanee con
`cpSync` `dereference: true`; ambiente dei figli senza `NODE_TEST_CONTEXT` e `CARONTE_*`.

## Criterio di arresto
Fermarsi quando i test mirati passano. Verify (dopo quality/review dell'orchestratore):
`node .claude/routing/quality-receipt.cjs check .icm/formale-settle/02_prova --tests tests/light-path-settle.test.cjs tests/formal-baseline-routing.test.cjs`.
Non eseguire `icm.cjs check` né la suite completa.
