# 04_ricevuta — ricevuta di qualità per runner

Run `qualita-typescript-001`, base `573104e`. Precondizione: la fase 03 è valida. Decisione: `../input/decisione.md`, punti 3, 6, 9 (casi 12-16, 18 check) e 12 (C6, C7). Il punto 12 prevale. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Portare `quality-receipt.cjs` a riconoscere i runner. `check` e l'impronta devono funzionare per `node`, `vitest` e `jest`, con le estensioni `.mts` e `.cts` e il typecheck. Al termine la suite `ts-quality` passa con `--strict`, cioè con T01 e T02 «verificata».

## Input
- `../input/decisione.md`, `../03_ub_quality/output/qualita-typescript-001/handoff.md`
- dalla root, in sola lettura: `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `tools/ub-quality/ub-quality.cjs`, `.claude/routing/delivery.cjs`, `formal/suites/ts-quality.json`, `formal/ts-quality/properties.json`

## Chi scrive cosa
- Il worker scrive il codice, il test e l'handoff `output/qualita-typescript-001/handoff.md`.
- L'orchestratore scrive `output/quality.json`, `output/review.json`, la ricevuta, crapper, mutator e `check`.

## File esatti (dalla root)
- `.claude/routing/quality-receipt.cjs`: modificato. Per i comandi `node` esistenti la ricevuta deve restare compatibile.
- `tests/quality-receipt-runners.test.cjs`: nuovo. Deve avere i nomi, i file e i test citati da T01 in `formal/ts-quality/properties.json`.

## Casi
1. Caso 12 (C6): progetto con soli file `.js` e nessun typecheck richiesto.
2. Caso 12b (C6): file `.ts` con `tsconfig`, dove il typecheck è obbligatorio e la sua assenza invalida la ricevuta.
3. Casi 13-16: impronta e `check` per runner, cambio di runner o di comando che invalida, `.mts` e `.cts` inclusi, prerequisiti mancanti con esito esplicito.
4. Caso 18, parte check (C7).
5. Una ricevuta scritta prima di questa fase per un comando `node --test` resta valida, se i file non sono cambiati.

## Limiti
- Non modificare `rules.cjs`, `runners.cjs` né `ub-quality.cjs`. Se serve, restituisci BLOCCATO con la modifica richiesta.
- Non toccare `delivery.cjs`, `icm.cjs` né gli altri file Non toccati del punto 1.
- Nei nuovi test non sono ammessi `skip`, `todo` e `only`. Fa eccezione uno skip condizionato a win32 o all'assenza degli strumenti, con la condizione sulla stessa riga.

## Criteri di accettazione
- `node --test tests/quality-receipt-runners.test.cjs` è verde.
- `node formal/gate.cjs --suite formal/suites/ts-quality.json --strict` esce con 0.
- L'handoff contiene la riga Dryer. La ricevuta è valida con il test mirato.

## Criterio di arresto
Fermati con i criteri verdi, oppure con BLOCCATO e l'evidenza se T01 non si verifica senza cambiare file delle fasi precedenti.
