# 04_giudizi - giudizio puro degli esiti TLC e Z3 e pool limitato

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0` (base della ricevuta
di qualità). Nessuna precondizione. Comandi dalla root. Resto: `input/decisione.md` D4, D5, D10, API righe 45-50.

## API
- `formal/lib/judge.cjs` (puro, nessun processo):
  - `parseStats(out) -> {generated, distinct, remaining}|null`: ultima corrispondenza di
    `([0-9,]+) states generated, ([0-9,]+) distinct states found, ([0-9,]+) states left on queue`
    (input/run.py riga 55), virgole tolte, tollera `\r\n`.
  - `judgeTlc({id, exit, marker}, {code, out, timedOut, error}) -> {ok, reason}`, nell'ordine:
    `timeout` (timedOut); `avvio fallito: <error.message>`; `output vuoto`; `exit <code> atteso <exit>`;
    `marcatore assente` (`out.includes(marker)`); solo con exit atteso 0: `statistiche assenti`,
    `coda non vuota: <remaining>`; altrimenti `{ok: true, reason: null}`. Mutante (exit 12/13) senza statistiche: ok.
  - `parseVerdict(out)`: prima riga non vuota, con trim. `judgeZ3({expected}, r) -> {ok, reason}`: ok solo se
    non timedOut, senza error e verdetto === expected; l'exit code non conta (unsat con code 1 è ok);
    `unknown`, `timeout`, vuoto, errore: mai ok (D4).
  - `tlcArgs(jar, c, metadir)` = `['-XX:+UseParallelGC','-cp',jar,'tlc2.TLC','-workers','1','-config',c.id+'.cfg','-metadir',metadir,c.module]`;
    `z3Args(sec)` = `['-smt2','-in','-T:'+sec]`.
- `formal/lib/pool.cjs`: `runPool(tasks, limit)` con `tasks` array di funzioni che restituiscono una promessa;
  risultati nell'ordine dei task, mai più di `limit` in corso; `defaultLimit(os) = max(1, n - 1)` con
  `n = os.availableParallelism ? os.availableParallelism() : os.cpus().length`.

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD. L'orchestratore produce `output/quality.json` e
`output/review.json` (crapper, dryer, mutator su judge.cjs e pool.cjs con `tests/formal-judge.test.cjs`).

## File esatti
Leggere solo: `input/decisione.md` righe 9-10, 15, 45-50, 89; `input/run.py` righe 11-36 e 46-61;
`input/casi-attesi.json` (marcatori ed exit per i casi dei test).
Scrivere: `formal/lib/judge.cjs`, `formal/lib/pool.cjs`, `tests/formal-judge.test.cjs`, handoff
`.icm/formale-gate/04_giudizi/output/formale-gate-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## Test da scrivere (almeno 12)
Ogni reason di TLC e Z3; exit 12 e 13 attesi; `\r\n`; numeri con virgola e ultima corrispondenza; argomenti
esatti di tlcArgs e z3Args; pool: ordine, concorrenza massima uguale al limite, limite 1, defaultLimit.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; valori esatti di tlcArgs, z3Args, parseStats, tutti i reason di judgeTlc, judgeZ3 e
  parseVerdict; runPool con limite 2 mantiene l'ordine e raggiunge esattamente 2 in corso; defaultLimit 7, 1, 3
  per 8 CPU, 1 CPU, 4 CPU senza availableParallelism;
- `node --test --test-reporter=tap tests/formal-judge.test.cjs`: exit 0, fail 0, skipped 0, pass >= 12;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-gate/04_giudizi --tests tests/formal-judge.test.cjs`.

## Casi limite
Output con BOM o righe vuote iniziali per Z3; statistiche ripetute (vale l'ultima); `error` senza `code`.
Test del pool con timer brevi (pochi ms) senza dipendere dall'orologio per l'ordine.

## Criterio di arresto
Fermarsi quando i test mirati passano; il check di qualità lo lancia l'orchestratore (verify:
`node -e "const s=require('./.icm/formale-gate/run.json').stages[3];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
