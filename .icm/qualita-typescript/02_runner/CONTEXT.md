# 02_runner — registro dei runner e bail-runner

Run `qualita-typescript-001`, base `573104e`. Precondizione: la fase 01 è valida. Decisione: `../input/decisione.md`, punti 2, 3 (API), 9 (casi 8, 17, 18) e 12 (C1, C4, C7). Il punto 12 prevale. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Creare `runners.cjs`, il registro unico dei runner `node`, `vitest` e `jest`, e portare `bail-runner.cjs` a usarlo con `--runner`. Per `node` il comportamento resta identico a oggi.

## Input
- `../input/decisione.md`, `../01_modelli/output/qualita-typescript-001/handoff.md`
- dalla root: `.claude/routing/rules.cjs` (solo lettura), `.claude/routing/delivery.cjs` (riferimento, Non toccato)

## Chi scrive cosa
- Il worker scrive il codice, i test e l'handoff `output/qualita-typescript-001/handoff.md`.
- L'orchestratore scrive `output/quality.json`, `output/review.json`, la ricevuta, crapper, mutator e `check`.

## File esatti (dalla root)
- `.claude/routing/runners.cjs`: nuovo, esporta `parseTestCommand`, `formatTestCommand`, `runArgs`, `coverageArgs`, `missingPrereqs`, `runnerVersion` e `bailCommand` (punto 3).
- `tools/ub-quality/bail-runner.cjs`: modificato. Carica il registro con try/require (C1) e accetta `--runner=<nome>`. Un runner sconosciuto esce con 2.
- `tests/ub-runners.test.cjs`: comportamento e API.
- `tests/ub-runners-grammar.test.cjs`: grammatica dei comandi e casi di rifiuto (C4).

## Casi
1. Caso 8: comandi `node --test`, `vitest run` e `jest` riconosciuti; `formatTestCommand` è l'inverso di `parseTestCommand`.
2. C4: `parseTestCommand` restituisce `null` quando `--import`, `--require`, `-r`, `--loader` o `--experimental-loader` compaiono senza `=`.
3. Caso 17 (C1): `bail-runner` funziona anche da una copia con symlink, e se il registro non si carica degrada in modo esplicito.
4. Caso 18, parte runner (C7): `runArgs` e `coverageArgs` per i tre runner, e `bail-runner --runner` per `vitest` e `jest`. Le parti copertura e check restano alle fasi 03 e 04.
5. `bailCommand('node', [...])` produce esattamente il comando attuale `node tools/ub-quality/bail-runner.cjs <test>`.
6. `missingPrereqs` e `runnerVersion` segnalano un runner assente senza lanciare eccezioni.

## Limiti
- Non modificare `rules.cjs`. Se serve cambiarlo, restituisci BLOCCATO e indica la modifica richiesta, perché la fase 01 deve riaprirsi.
- Non toccare `ub-quality.cjs`, `quality-receipt.cjs` né i file Non toccati del punto 1.
- Niente rete e niente installazioni globali. I test con vitest e jest reali appartengono alla fase 05; qui si usano finti eseguibili locali.
- Nei nuovi test non sono ammessi `skip`, `todo` e `only`. Fa eccezione uno skip condizionato a win32, con la condizione sulla stessa riga.

## Criteri di accettazione
- `node --test tests/ub-runners.test.cjs tests/ub-runners-grammar.test.cjs` è verde.
- I sette export sono presenti. `node tools/ub-quality/bail-runner.cjs --runner=x a.test.cjs` esce con 2.
- L'handoff contiene la riga Dryer. La ricevuta è valida con i due test mirati.

## Criterio di arresto
Fermati con i criteri verdi, oppure con BLOCCATO se serve cambiare `rules.cjs` o l'API del punto 3.
