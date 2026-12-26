# 01_test - test F04 T12 e F09 T01 contro la base a5e3d1c

Run: `.icm/formale-verifica/run.json` (runId `formale-verifica-001`), base Git della revisione `4929374`.
Comandi dalla root. Fonte unica: `input/decisione.md` (PR 3), da leggere per intero (33 righe).

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD. Solo test, fixture e `formal/properties.json`:
nessun file di produzione. crapper e mutator non si applicano (decisione.md, Criteri: tutto sta in tests/);
per questo la fase non dichiara `output/quality.json` né `output/review.json`.

## File esatti
Leggere: `input/decisione.md`; `tests/ptc-mcp-policy.test.cjs` righe 1-179 (modello degli helper);
`tests/ptc-mcp-server.test.cjs` (createSession/dispatch); per i simboli usati, con ricerca mirata:
`tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `.claude/hooks/enforce-worker.cjs`,
`.claude/hooks/validate-agent-brief.cjs`, `.claude/hooks/coordinator-budget.cjs`, `.claude/routing/policy.json`;
`formal/lib/coverage.cjs` (solo validateProperties), `formal/tla/cases.json`, `formal/z3/expected.json`,
`tests/fixtures/formal/findings.json` (sola lettura).
Scrivere solo:
- `tests/formal-f04-t12-ptc-entrypoints.test.cjs` (tre test T12, titoli esatti di decisione.md);
- `tests/formal-f09-t01-brief-matrix.test.cjs` (cinque test T01, titoli esatti);
- `tests/fixtures/formal/f09-t01-generate.cjs` (ROWS, evaluate, CLI `--kit --out`);
- `tests/fixtures/formal/f09-t01-decisions.json` (generata dal worktree di a5e3d1c, mai a mano);
- `formal/properties.json` (solo F04.casi.T12 e F09.casi.T01);
- handoff `.icm/formale-verifica/01_test/output/formale-verifica-001/handoff.md` (log azioni e motivi, comando
  di generazione della fixture, esito dei test mirati).

## Processo
1. Test T12 e T01 secondo decisione.md; il worktree della base va in una directory temporanea e si rimuove.
2. Fixture generata con `node tests/fixtures/formal/f09-t01-generate.cjs --kit <worktree> --out <file>`.
3. properties.json: voci `{file, test}` senza `difetto`.
4. Test mirati: `node --test tests/formal-f04-t12-ptc-entrypoints.test.cjs tests/formal-f09-t01-brief-matrix.test.cjs`.
   Diagnostica facoltativa: `node formal/gate.cjs --property F04,F09` (exit 0, senza «T12 senza test» né «T01 senza test»).

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; `validateProperties` su `formal/properties.json` reale restituisce `[]`;
- F04.casi.T12 = esattamente i tre titoli T12, F09.casi.T01 = esattamente i cinque titoli T01, solo `{file,test}`;
  ogni titolo citato è presente nel file di test;
- F04.casi.T30 identico a `4929374`; F04 T10/T11/T22 e F09 T19/T21/T22 vuoti;
- fixture con `base` `a5e3d1c` e `righe` non vuote; generatore presente;
- `node --test --test-reporter=tap` sui due test: exit 0, fail 0, cancelled 0, skipped 0, todo 0, pass >= 8.
Lasciati alla revisione del diff dell'orchestratore: nessun file di produzione, test sotto 5 s.

## Casi limite
Windows: `process.execPath`, `path.join`, `realpathSync.native` sulla temporanea, nessuna shell.
Ambiente dei figli senza `NODE_TEST_CONTEXT`, `CARONTE_*`, `CLAUDE_*`. I test T01 non usano la base Git a runtime.
Un deny nato da TypeError, ReferenceError o ENOENT va rifiutato dal generatore, non registrato.

## Criterio di arresto
Fermarsi quando i test mirati passano e il verify esce 0:
`node -e "const s=require('./.icm/formale-verifica/run.json').stages[0];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`.
Non eseguire `icm.cjs check` né la suite completa.
