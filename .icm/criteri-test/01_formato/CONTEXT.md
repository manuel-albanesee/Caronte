# 01_formato: criteri di accettazione legati a test del piano

Fase della catena `criteri-test-001`, la prima: nessuna dipendenza. Fonte: `input/decisione.md`, punti 1, 5 e 6; la sezione finale «Prove fatte e correzioni» prevale.

## Obiettivo

Il piano accetta criteri legati a ID di test del piano (`file#selettore`) o dichiarati `untestable`, li rifiuta con i messaggi esatti della decisione e continua ad accettare i piani di oggi.

## Input

- `input/base.txt` (commit base della catena) e `input/decisione.md`.
- `.claude/routing/delivery.cjs`: comando `plan` e funzione che dà l'ID dei test del piano.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `01_formato/output/criteri-test-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator su `criteria-proof.cjs` e `delivery.cjs` con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- `delivery.cjs` e `criteria-proof.cjs` cambiano in 01, 02 e 03: a modulo finito, dopo 03, ricevute di qualità e check di 01, 02 e 03 si rifanno in quest'ordine.

## File esatti

- Nuovi: `.claude/routing/criteria-proof.cjs`, `tests/criteria-proof.test.cjs`.
- Da modificare: `.claude/routing/delivery.cjs`, solo l'aggancio in `plan` (poche righe).
- Test mirati (RT), uguali nelle tre fasi: `tests/criteria-proof.test.cjs`, `tests/criteria-red.test.cjs`, `tests/criteria-outcome.test.cjs`, `tests/formal-criteria.test.cjs`, `tests/delivery-guards.test.cjs`. Motivo: a modulo finito `criteria-proof.cjs` e `delivery.cjs` contengono il codice di tutte le fasi e la ricevuta di qualità misura con il mutator tutte le funzioni cambiate rispetto alla base; con i soli test della fase resterebbero scoperte le funzioni delle altre. `formal-criteria.test.cjs` copre `formal/criteria/queries.cjs`; `delivery-guards.test.cjs` resta negli RT per `plan` e `handoff` di `delivery.cjs`. `tests/delivery-check.test.cjs` e `tests/delivery-equivalence.test.cjs` non sono tra gli RT per i tempi misurati da soli (criteria-proof 0,5 s, criteria-red 10 s, criteria-outcome 12 s, formal-criteria 8 s, delivery-check 48 s, delivery-guards 6 s, delivery-equivalence 20 s): ogni mutante ancora vivo esegue tutti gli RT e con loro il giro del mutator durava ore; sono test esistenti di altre parti, restano in TESTS e FLOOR e il verify li esegue sempre come controllo finale. Un mutante in `delivery.cjs` ucciso solo da questi due si uccide con un test negli RT o si motiva nell'handoff. `tests/routing.test.cjs` non è tra gli RT perché non può girare nelle copie con collegamenti simbolici del mutator (lì fallisce il test «conflitto personalizzato non sovrascritto», provato); resta tra i TESTS del verify, eseguiti dall'orchestratore e dalla CI. `criteria-red.test.cjs` è output di 02, `criteria-outcome.test.cjs` e `formal-criteria.test.cjs` di 03, non input di questa fase: li legge solo il verify.
- TESTS e FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/autopilot.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`.

## Firme e formati controllati dal verify

- `criteria-proof.cjs` esporta `validateCriteria(spec, testIdOf)` e `linkedTests(spec, testIdOf)`, funzioni pure con dipendenze iniettate.
- `spec.tests` sono i test del piano; `testIdOf(entry)` restituisce `{id, runner}`, con `id` uguale a `file#selettore` o `file`. Gli ID noti sono quelli di tutti gli entry.
- Criterio: `{id, description, tests:[testId], expect}` con `expect` obbligatorio tra `red-green`, `green-green` e `green`, oppure `{id, description, untestable:"motivo"}`. Un criterio senza `tests` né `untestable`, o un piano senza `criteria`, resta valido come oggi.
- `validateCriteria` lancia `Error` al primo errore, criteri in ordine e controlli in quest'ordine:
  1. `tests` e `untestable` insieme: `Criterio <id>: indica tests oppure untestable, non entrambi.`
  2. `untestable` vuoto o di soli spazi: `Criterio <id>: untestable richiede un motivo non vuoto.`
  3. `tests` non è un array non vuoto di stringhe: `Criterio <id>: tests deve elencare ID di test del piano (file#selettore).`
  4. `expect` assente o diverso: `Criterio <id>: expect deve essere red-green, green-green o green.`
  5. ID fuori dal piano: `Criterio <id>: test sconosciuto <testId>.`
  6. `red-green` con un ID senza `#`: `Criterio <id>: red-green richiede un test con selettore.`
  7. `red-green` o `green-green` con runner fuori da node, vitest, jest e pytest (dotnet, maven, gradle): `Criterio <id>: prova rossa non disponibile per <runner>: usa expect green.`
  8. dopo tutti i criteri, stesso ID in un criterio red-green e in uno green-green: `Test <testId>: legato a criteri red-green e green-green insieme.`
- `linkedTests` dà un elemento per ID legato, in ordine di prima comparsa: `{testId, runner, criteria:[id]}`; esclude i criteri `untestable` e quelli senza `tests`.
- `delivery.cjs` richiede `./criteria-proof.cjs` e `plan` rifiuta il piano con il messaggio di `validateCriteria`.
- Il verify prova dieci casi d'errore, un piano senza `criteria`, uno con un criterio di oggi, uno misto valido (con `green` su dotnet) e `linkedTests`.

## Limiti

- Nessuna esecuzione di test né prova rossa (fase 02). Niente in telemetry, policy, icm, autopilot.
- Niente `tests/fixtures`, nessun test lento; un test esistente rotto si adatta senza ridurre test o assert.

## Criteri di accettazione

1. Ogni caso d'errore dà il messaggio esatto; i piani di oggi passano.
2. `plan` di `delivery.cjs` usa `validateCriteria`.
3. Handoff con riga Dryer, ricevuta di qualità valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
