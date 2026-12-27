# 03_esito: esito calcolato dei criteri, review, percorso isolato, modelli e documenti

Fase della catena `criteri-test-001`. Dipende da 02_prova_rossa. Fonte: `input/decisione.md`, punti 3, 4, 7 e 8; la sezione finale prevale: `soddisfatto-solo-verde` conta come soddisfatto ma la review lo mostra come tale, P2 si prova in CI, P3 è un limite documentato.

## Obiettivo

Caronte calcola l'esito di ogni criterio legato dalla ricevuta di `check` e da `red.json`, non dal resoconto del worker; la review si blocca se un criterio calcolato non è soddisfatto; modelli formali, CI e documenti allineati.

## Input

- `input/base.txt`, `input/decisione.md`, gli handoff di 01 e 02.
- `.claude/routing/criteria-proof.cjs`, `.claude/routing/delivery.cjs`, `tests/criteria-proof.test.cjs`, `tests/criteria-red.test.cjs`, `formal/gate.cjs` e i file esistenti tra gli output.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `03_esito/output/criteri-test-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator su `criteria-proof.cjs`, `delivery.cjs` e `formal/criteria/queries.cjs` (documenti, JSON e workflow esenti: senza logica) con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- `delivery.cjs` e `criteria-proof.cjs` cambiano in 01, 02 e 03: a modulo finito, dopo 03, ricevute di qualità e check di 01, 02 e 03 si rifanno in quest'ordine.

## File esatti

- Da modificare: `.claude/routing/delivery.cjs`, `.github/workflows/tests.yml`, `CHANGELOG.md`, `GUIDA.md`, `.claude/routing/CONSEGNA.md`, `.claude/skills/procedure/references/bug-fix.md`, `.claude/skills/procedure/references/feature.md`, `previous-files.json`, `docs/confronto-formale.md`.
- Nuovi: `.claude/routing/criteria-proof.cjs`, `tests/criteria-outcome.test.cjs`, `formal/suites/criteria.json`, `formal/criteria/properties.json`, `formal/criteria/queries.cjs`, `tests/formal-criteria.test.cjs`.
- Test mirati (RT), uguali nelle tre fasi: `tests/criteria-proof.test.cjs`, `tests/criteria-red.test.cjs`, `tests/criteria-outcome.test.cjs`, `tests/formal-criteria.test.cjs`, `tests/delivery-guards.test.cjs`. Motivo: a modulo finito `criteria-proof.cjs` e `delivery.cjs` contengono il codice di tutte le fasi e la ricevuta di qualità misura con il mutator tutte le funzioni cambiate rispetto alla base; con i soli test della fase resterebbero scoperte le funzioni delle altre. `formal-criteria.test.cjs` copre `formal/criteria/queries.cjs`; `delivery-guards.test.cjs` resta negli RT per `plan` e `handoff` di `delivery.cjs`. `tests/delivery-check.test.cjs` e `tests/delivery-equivalence.test.cjs` non sono tra gli RT per i tempi misurati da soli (criteria-proof 0,5 s, criteria-red 10 s, criteria-outcome 12 s, formal-criteria 8 s, delivery-check 48 s, delivery-guards 6 s, delivery-equivalence 20 s): ogni mutante ancora vivo esegue tutti gli RT e con loro il giro del mutator durava ore; sono test esistenti di altre parti, restano in TESTS e FLOOR e il verify li esegue sempre come controllo finale. Un mutante in `delivery.cjs` ucciso solo da questi due si uccide con un test negli RT o si motiva nell'handoff. `tests/routing.test.cjs` non è tra gli RT perché non può girare nelle copie con collegamenti simbolici del mutator (lì fallisce il test «conflitto personalizzato non sovrascritto», provato); resta tra i TESTS del verify, eseguiti dall'orchestratore e dalla CI.
- TESTS e FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/autopilot.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`.

## Firme e formati controllati dal verify

- `computeCriteria(spec, checkReceipt, redReceipt, handoff, freshness)` restituisce `{criteria:[{id, status, workerClaim}], review}`; `checkReceipt = {passed}` è il verde di `check`, `redReceipt` è `red.json` o `null`, `handoff` è `{<id>: testo}` o `null`, `freshness = {check, red}` booleani.
- Stato per criterio legato (con più test vale il primo non soddisfatto):
  - ricevuta di `check` non fresca o non verde: `non verificato`; `green`: `soddisfatto-solo-verde`;
  - red-green o green-green con `red.json` mancante, vecchio o senza il test: `non verificato`;
  - red-green: base `assertion` o `load-attributed` dà `soddisfatto`; base `pass` dà `non soddisfatto: test già verde alla baseline`; altre classi `non verificato: rosso non attribuibile`;
  - green-green: base `pass` con `ran` >= 1 dà `soddisfatto`, altrimenti `non soddisfatto: test non verde alla baseline (non è un refactoring)`;
  - `untestable`: stato `non provabile` con `reason`; il resoconto del worker è sempre `workerClaim` e non cambia lo stato.
- `review`: `blocked` se un criterio calcolato non è `soddisfatto` o `soddisfatto-solo-verde`, `proven-pending-coordinator-review` se tutti lo sono, `null` senza criteri legati.
- In `delivery.cjs`: handoff e `attachCriteria` mostrano gli stati; `reviewBinding` riceve `redDigest`; il percorso isolato produce la stessa prova e lo stesso esito.
- `node formal/gate.cjs --suite formal/suites/criteria.json` esce con 0. TLA+: accettato implica prova rossa del test corrente (mutante: togliere il confronto di testDigest). Z3 sulla tabella di `computeCriteria` (mutante: `load-env` accettato come rosso), o test esaustivo in `tests/formal-criteria.test.cjs` se la tabella è piccola.
- CI (`tests.yml`): nuovi test e suite formale; su Windows un test di pulizia controlla che `node_modules` resti intatto (P2).
- Documenti: formato, messaggi, stati e review in `CONSEGNA.md` e `GUIDA.md`, con il limite P3 (un falso verde alla base blocca, non accetta); red-green in `bug-fix.md`, green-green e green in `feature.md`; `CHANGELOG.md`, `docs/confronto-formale.md` e `previous-files.json` secondo le loro convenzioni.
- Il verify esegue `computeCriteria` su undici casi (red-green soddisfatto, base verde, load-env, prova vecchia o mancante, check vecchio, green-green, green) e su `workerClaim`, e convalida i tre JSON.

## Limiti e criteri di accettazione

- Niente `tests/fixtures` né test lenti. Prova chiave: test rosso sostituito da `assert.ok(true)`, prova vecchia, base rieseguita verde, criterio non soddisfatto, review `blocked`.
- Handoff con riga Dryer, ricevuta valida, gate formale verde.
- Nessuno skip, todo o only nei test nuovi, salvo uno skip motivato con win32, tool, formal, tlc o z3 nella stessa riga (strumento assente; con TLC e Z3 installati, come qui e nella CI, i test formali girano davvero).

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
