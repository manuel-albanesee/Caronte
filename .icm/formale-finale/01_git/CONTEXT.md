# 01_git - ripetizione del rev-parse muto (PR 21)

Run `.icm/formale-finale/run.json` (runId `formale-finale-001`). Comandi dalla root. Prima fase, nessuna dipendenza.
Fonte unica: `../input/decisione.md` (punti 1-4 e 6, criterio 01).

## Scopo
`gitRead(run, args)` esegue `run()` e ripete una sola volta se `args[0] === 'rev-parse'`, senza errore di avvio, senza
segnale, con stato diverso da 0 e stderr vuoto. Un errore vero di Git (stderr presente) resta immediato; i comandi che
scrivono non si ripetono mai. Due copie motivate: `.claude/routing/state.cjs` (usata da `delivery.cjs`, `stateDir` e
`formal/budget.cjs`) e `isolated-delivery.cjs` (esportata da li, usata per l'isolamento), perche il modulo di
isolamento sta fuori dal repository del progetto e non puo dipendere da file che il worker modifica. `isolation.cjs`
non cambia. Messaggio di ripiego di `delivery.cjs`:
`git <comando> non riuscito: stato <n>, stderr vuoto`; gli altri messaggi restano uguali. Se fallisce due volte di fila
il controllo resta rosso con quel messaggio. Scartati: ripetere ogni comando, piu tentativi con attesa, file nuovi.

## Chi scrive cosa
- implementazione-sonnet: `isolated-delivery.cjs`, `.claude/routing/state.cjs`,
  `.claude/routing/delivery.cjs`, `.claude/routing/formal/budget.cjs`, `tests/git-read.test.cjs` (TDD),
  `tests/mutants-deliv.test.cjs` (nuovo test «applyCandidate: Git muto una volta sola non blocca, due volte sì»; gli
  altri test del file restano invariati), `previous-files.json` (hash precedenti dei file `.claude` modificati), handoff
  `output/formale-finale-001/handoff.md` (log azioni e motivi, riga `Dryer: ...` con la doppia copia motivata).
- Orchestratore: `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-finale/01_git --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/git-read.test.cjs tests/grant-state.test.cjs tests/mutants-deliv.test.cjs tests/budget.test.cjs" --receipt .icm/formale-finale/01_git isolated-delivery.cjs .claude/routing/state.cjs .claude/routing/delivery.cjs .claude/routing/formal/budget.cjs`.

## File esatti
Solo gli outputs del manifest; unico input `../input/decisione.md`. Codice misurato con crapper e mutator: i quattro file
`.cjs` sopra (`isolated-delivery.cjs`, `.claude/routing/state.cjs`, `.claude/routing/delivery.cjs`,
`.claude/routing/formal/budget.cjs`). `isolated-delivery.cjs` cambia l'impronta salvata da `caronte isolate enable`:
dirlo nell'handoff. I test esistenti `tests/grant-state.test.cjs` e `tests/budget.test.cjs` non sono outputs e restano
invariati; `tests/mutants-deliv.test.cjs` e un output solo per il nuovo test indicato sopra.

## Test mirati
`node --test tests/git-read.test.cjs tests/grant-state.test.cjs tests/mutants-deliv.test.cjs tests/budget.test.cjs`

## Criteri
Rev-parse muto poi riuscito: due chiamate ed esito riuscito. Muto due volte: due chiamate ed errore con comando e stato.
Una sola chiamata con altro comando, errore di avvio, segnale, stderr presente, stato 0. In `applyCandidate` Git muto
una volta sola non blocca, due volte sì. Test esistenti invariati e verdi.
CRAP < 10, mutanti uccisi o motivati come equivalenti, coppie dryer motivate.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-finale/01_git --tests tests/git-read.test.cjs tests/grant-state.test.cjs tests/mutants-deliv.test.cjs tests/budget.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
