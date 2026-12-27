# 01_motivi - motivi dei fallimenti nel log del gate formale

Run `.icm/formale-diagnosi/run.json` (runId `formale-diagnosi-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (formato di `error`, limite di 300 caratteri, riga del gate, criteri).

## Scopo
Il gate formale stampa nel log il motivo di ogni fallimento: test-reporter.cjs registra `error` sui soli test
falliti, coverage.cjs lo mostra tra parentesi accanto al nome, gate.cjs stampa gli errori di indicizzazione
come `risultati dei test non validi: ...` prima della riga finale. Esiti ed exit code invariati.

## Chi scrive cosa
- implementazione-sonnet: `formal/test-reporter.cjs`, `formal/lib/coverage.cjs`, `formal/gate.cjs`,
  `tests/formal-gate.test.cjs`, `tests/formal-coverage.test.cjs`, handoff
  `output/formale-diagnosi-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore: `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-diagnosi/01_motivi --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/formal-gate.test.cjs tests/formal-coverage.test.cjs tests/formal-judge.test.cjs" --receipt .icm/formale-diagnosi/01_motivi formal/gate.cjs formal/lib/coverage.cjs formal/test-reporter.cjs`.

## File esatti
Solo gli outputs del manifest. `tests/formal-judge.test.cjs`, `formal/lib/judge.cjs` e `formal/lib/pool.cjs`
sono input (non si modificano).

## Test mirati
`node --test tests/formal-gate.test.cjs tests/formal-coverage.test.cjs tests/formal-judge.test.cjs`

## Criteri
Quelli di decisione.md: test mirati verdi, esiti ed exit code invariati, `error` solo sui test falliti e al
massimo 300 caratteri; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-diagnosi/01_motivi --tests <i tre test>`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
