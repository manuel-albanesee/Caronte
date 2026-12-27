# 02_prova_rossa: prova rossa alla baseline in check

Fase della catena `criteri-test-001`. Dipende da 01_formato. Fonte: `input/decisione.md`, punti 2, 3, 4, 5 e 9; la sezione finale «Prove fatte e correzioni» prevale (P0, P1, filtro `1..0`).

## Obiettivo

Quando i test mirati di `check` sono tutti verdi, eseguire una volta alla baseline i test legati a criteri red-green o green-green, classificarne l'esito e registrarlo in `red.json`, con cache.

## Input

- `input/base.txt`, `input/decisione.md`, l'handoff di 01_formato.
- `.claude/routing/criteria-proof.cjs` e `tests/criteria-proof.test.cjs` (da 01); `.claude/routing/delivery.cjs` (comando `check`).

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `02_prova_rossa/output/criteri-test-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator su `criteria-proof.cjs` e `delivery.cjs` con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- `delivery.cjs` e `criteria-proof.cjs` cambiano in 01, 02 e 03: a modulo finito, dopo 03, ricevute di qualità e check di 01, 02 e 03 si rifanno in quest'ordine.

## File esatti

- Da modificare: `.claude/routing/criteria-proof.cjs`, `.claude/routing/delivery.cjs` (aggancio in `check`, scrittura di `red.json`).
- Nuovo: `tests/criteria-red.test.cjs`.
- Test mirati (RT), uguali nelle tre fasi: `tests/criteria-proof.test.cjs`, `tests/criteria-red.test.cjs`, `tests/criteria-outcome.test.cjs`, `tests/formal-criteria.test.cjs`, `tests/delivery-guards.test.cjs`. Motivo: a modulo finito `criteria-proof.cjs` e `delivery.cjs` contengono il codice di tutte le fasi e la ricevuta di qualità misura con il mutator tutte le funzioni cambiate rispetto alla base; con i soli test della fase resterebbero scoperte le funzioni delle altre. `formal-criteria.test.cjs` copre `formal/criteria/queries.cjs`; `delivery-guards.test.cjs` resta negli RT per `plan` e `handoff` di `delivery.cjs`. `tests/delivery-check.test.cjs` e `tests/delivery-equivalence.test.cjs` non sono tra gli RT per i tempi misurati da soli (criteria-proof 0,5 s, criteria-red 10 s, criteria-outcome 12 s, formal-criteria 8 s, delivery-check 48 s, delivery-guards 6 s, delivery-equivalence 20 s): ogni mutante ancora vivo esegue tutti gli RT e con loro il giro del mutator durava ore; sono test esistenti di altre parti, restano in TESTS e FLOOR e il verify li esegue sempre come controllo finale. Un mutante in `delivery.cjs` ucciso solo da questi due si uccide con un test negli RT o si motiva nell'handoff. `tests/routing.test.cjs` non è tra gli RT perché non può girare nelle copie con collegamenti simbolici del mutator (lì fallisce il test «conflitto personalizzato non sovrascritto», provato); resta tra i TESTS del verify, eseguiti dall'orchestratore e dalla CI. `criteria-outcome.test.cjs` e `formal-criteria.test.cjs` sono output di 03, non input di questa fase: li legge solo il verify.
- TESTS e FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/autopilot.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`.

## Firme e formati controllati dal verify

- `criteria-proof.cjs` esporta anche `buildBase(repo, spec, links, {git, tmpRoot})`, `classifyBase(test, run, planFiles)`, `proveRed(repo, spec, {runTest, git, tree, budgetMs, now})` e `redFreshness(repo, spec, receipt, tree)`.
- `buildBase` (P0), senza `git worktree`: in `mkdtemp(caronte-red-)` export di HEAD con indice temporaneo (`GIT_INDEX_FILE`, `read-tree`, `checkout-index -a`); poi contenuto corrente dei tracciati modificati fuori dal piano; poi, per ogni file di `spec.files`, `git show <baseline>:<file>`, cancellandolo dalla copia se lì è assente; infine contenuto corrente dei soli file di test legati. `node_modules` collegato con junction (symlink fuori da Windows); pulizia in `finally`: prima `unlink` del junction, poi `rmSync`, e `node_modules` originale resta intatto.
- `proveRed`: limite 300 s per test, totale `budgetMs` (default `CARONTE_RED_BUDGET_MS` = 600000); cache per (runner, testId, digest del comando, digest del file di test).
- `classifyBase(test, run, planFiles)`, con `test = {testId, runner}` e `run = {exitCode, error, tail, ran}`, restituisce `{kind, attributedTo}`: `attributedTo` è il file del piano nominato, altrimenti `null`. Per node (P1), in quest'ordine:
  - `timeout`: `run.error.code === 'ETIMEDOUT'`;
  - `no-match`: una riga `1..0` nel tail, anche con `# pass 1`, oppure exit 0 con `ran` 0;
  - `pass`: exit 0 con `ran` >= 1;
  - errore di caricamento: `not ok N - <file del test>` con `# Error: Cannot find module '<m>'` o `# SyntaxError: The requested module '<m>' does not provide an export named ...`; `load-attributed` se `<m>`, tolti i prefissi `./` e `../`, è un file non di test di `planFiles` o ne è il suffisso dopo `/`, altrimenti `load-env` (pacchetto mancante, mai rosso valido);
  - `assertion`: `not ok N - <selettore>` con qualsiasi `code`, anche un `TypeError` a runtime (correzione P1).
  - vitest, jest e pytest con i loro segnali equivalenti (pytest exit 5 = `no-match`), coperti dai test del worker.
- `red.json` in `<state>/<id>/red.json`: `{baseline, testDigest, results:[{testId, runner, kind, exitCode, ran, log, attributedTo, key}], ranAt}`; `redFreshness` la dà fresca solo se baseline, testDigest e chiavi coincidono.
- Il verify esegue `classifyBase` su otto tail: asserzione, errore a runtime, modulo del piano mancante (`'../src/nuovo.cjs'` dà `src/nuovo.cjs`), export ESM mancante (`'../lib/v.mjs'` dà `lib/v.mjs`), pacchetto mancante (`'left-pad'` dà `load-env`), `1..0` con `# pass 1`, verde, timeout.

## Limiti

- Prova rossa solo se tutto è verde; niente esito dei criteri né review (fase 03).
- Niente `tests/fixtures`; i test su Git e sulla copia usano repository temporanei piccoli. Skip solo con un motivo che nomina win32 o junction nella stessa riga.

## Criteri di accettazione

1. Classi e `attributedTo` come sopra; `check` scrive `red.json` solo con tutto verde e lo riusa se fresco.
2. La pulizia non tocca `node_modules` originale. Handoff con riga Dryer, ricevuta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
