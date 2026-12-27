# 01_test - test che non uccidono pid riassegnati e limiti di tempo per runner lenti

Run `.icm/formale-processi/run.json` (runId `formale-processi-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (sintomo, causa, correzioni scartate, criteri).

## Scopo
Nella CI Windows i comandi git dei test in parallelo a drain uscivano con errore e stderr vuoto perché
drain.test.cjs chiamava process.kill(pid) su figli già terminati, il cui numero Windows riassegna subito.
Le pulizie usano child.kill() sull'oggetto del figlio; due limiti di tempo stretti vengono allargati.

## Chi scrive cosa
- implementazione-haiku: `tests/drain.test.cjs`, `tests/supervise.test.cjs`, `tests/ptc-local.test.cjs`,
  `tests/auto-update.test.cjs`, handoff `output/formale-processi-001/handoff.md` (log azioni e motivi,
  riga `Dryer: ...`, esito dei test mirati).
- Le quattro modifiche sono già nel working tree (git diff: 4 file, +9/-8): il worker le confronta con
  decisione.md, completa solo ciò che manca e non cambia asserzioni.
- Nessuna ricevuta di qualità (`quality.json`, `review.json`): la fase modifica solo test.

## File esatti
Solo gli outputs del manifest. Nessun file di prodotto (`.claude/routing/state.cjs` e gli altri restano
invariati: sameProcess protegge già il codice di prodotto).

## Test mirati
`node --test tests/drain.test.cjs tests/supervise.test.cjs tests/ptc-local.test.cjs tests/auto-update.test.cjs`
(verify del manifest, timeoutMs 600000).

## Arresto
Fermarsi quando i test mirati passano. Per toccare un file fuori dagli outputs o cambiare un'asserzione,
fermarsi e chiedere. Non eseguire icm.cjs check né la suite completa; niente commit.
