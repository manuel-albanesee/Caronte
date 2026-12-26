# 03_ub_quality — ub-quality per runner, scelta dei test, tipi

Run `qualita-typescript-001`, base `573104e`. Precondizione: la fase 02 è valida. Decisione: `../input/decisione.md`, punti 3, 4, 6, 9 (casi 1-7, 9-11, 18 copertura, 19) e 12 (C2, C3, C4, C7, C8). Il punto 12 prevale. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Far usare il registro a `ub-quality.cjs`, con scelta prudente dei test (punto 4), copertura per runner e controllo dei tipi con il `tsc` del progetto (punto 6). Al termine la proprietà T02 della suite risulta «verificata».

## Input
- `../input/decisione.md`, `../02_runner/output/qualita-typescript-001/handoff.md`
- dalla root, in sola lettura: `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `tools/ub-quality/bail-runner.cjs`, `.claude/routing/delivery.cjs`, `formal/suites/ts-quality.json`, `formal/ts-quality/properties.json`

## Chi scrive cosa
- Il worker scrive il codice, i test e l'handoff `output/qualita-typescript-001/handoff.md`.
- L'orchestratore scrive `output/quality.json`, `output/review.json`, la ricevuta, crapper, mutator e `check`.

## File esatti (dalla root)
- `tools/ub-quality/ub-quality.cjs`: modificato.
- `tests/ub-quality-select-ts.test.cjs`: nuovo. Deve avere i nomi, i file e i test citati da T02 in `formal/ts-quality/properties.json`.
- `tests/ub-quality.test.cjs`: modificato solo dove il comportamento cambia. I casi esistenti per `node` restano verdi.

## Casi
1. Casi 1-7: scelta dei test per i runner `node`, `vitest` e `jest`, con estensioni JS e TS. In caso di dubbio si sceglie l'opzione prudente.
2. Caso 9: un runner assente o una versione non supportata producono un esito esplicito, mai un verde.
3. Casi 10-11: copertura per runner tramite `coverageArgs`. Senza dati di copertura, il controllo resta aperto.
4. Caso 18, parte copertura (C7).
5. Caso 19 (C2): `tsc --listFiles` del progetto, con i casi aggiuntivi del punto 12. Un file fuori da `listFiles` non conta come tipizzato.
6. C3: ricerca testuale nella configurazione di vitest e jest, e nei flag `--import=` e simili di node.
7. C4: `mock.module(` rende prudente la scelta dei test.
8. C8: il nome del pacchetto si verifica con `lstat` (niente symlink falsi).

## Limiti
- Non modificare `rules.cjs`, `runners.cjs` né `bail-runner.cjs`. Se serve, restituisci BLOCCATO, perché le fasi 01 e 02 devono riaprirsi.
- Non toccare `quality-receipt.cjs` né i file Non toccati del punto 1.
- Nei nuovi test non sono ammessi `skip`, `todo` e `only`. Fa eccezione uno skip condizionato a win32 o all'assenza degli strumenti, con la condizione sulla stessa riga.
- T01 può restare «non verificata» fino alla fase 04.

## Criteri di accettazione
- `node --test tests/ub-quality-select-ts.test.cjs tests/ub-quality.test.cjs` è verde.
- `node formal/gate.cjs --suite formal/suites/ts-quality.json` esce con 0 e T02 risulta «verificata».
- L'handoff contiene la riga Dryer. La ricevuta è valida con i due test mirati.

## Criterio di arresto
Fermati con i criteri verdi, oppure con BLOCCATO e l'evidenza se T02 non si verifica senza cambiare file delle fasi precedenti.
