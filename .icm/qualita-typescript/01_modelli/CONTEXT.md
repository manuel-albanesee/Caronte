# 01_modelli — modelli prima del codice

Run `qualita-typescript-001`, base `573104e`. Decisione: `../input/decisione.md`, punti 1, 4, 7, 11 (fase 1) e 12 (C9). Il punto 12 prevale su tutto il resto. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Fissare regole e modelli prima del codice. In questa fase nascono `rules.cjs`, l'opzione `--suite` di `formal/gate.cjs` e la suite `ts-quality`, che contiene T01 (TLA+, 6 casi TLC) e T02 (Z3, 8 query secondo C9). Il gate predefinito non cambia.

## Input
- `../input/decisione.md`
- dalla root: `formal/properties.json`, `formal/z3/smt.cjs`, `formal/lib/judge.cjs`, `tests/formal-models.test.cjs`, `tests/formal-z3-queries.test.cjs`. Sono riferimenti di formato e restano invariati.

## Chi scrive cosa
- Il worker scrive il codice, i modelli, il test e l'handoff `output/qualita-typescript-001/handoff.md`.
- L'orchestratore scrive `output/quality.json`, `output/review.json`, la ricevuta, crapper, mutator e `check`.

## File esatti (dalla root)
- `.claude/routing/rules.cjs`: nuovo, regole condivise (punti 4 e 7).
- `formal/gate.cjs`: modificato, aggiunge `--suite <file>`. Senza `--suite` il comportamento resta identico.
- `formal/suites/ts-quality.json`: la suite. Gli id delle proprietà sono esattamente `T01` e `T02`.
- `formal/ts-quality/`: `properties.json`, `findings.json`, `cases.json`, `expected.json`, `queries.cjs`.
- `formal/ts-quality/tla/`: `QualityReceipt.tla`, più un `.cfg` per ogni caso TLC: `QR_SAFE.cfg` (modello), `QR_M1.cfg`…`QR_M4.cfg` (mutanti) e `QR_PROBE_NeverVitestAccepted.cfg` (raggiungibilità).
- `tests/formal-ts-quality.test.cjs`: test mirato.

## Casi
1. Il caso 21 del punto 9: il gate predefinito resta a 27 casi e 184 query (vedi i test Non toccati). Il caso viene da un test di questa fase che lancia il gate senza `--suite`. Su Linux richiede circa 85 s.
2. T01: il modello regge in `QR_SAFE`, ciascun mutante `QR_M1`-`QR_M4` viene violato e la sonda di raggiungibilità trova lo stato.
3. T02 (C9): 1 query di sicurezza unsat, 1 di raggiungibilità sat e 6 mutanti sat. Totale 8.
4. Le proprietà citano test delle fasi 02-04 che ancora non esistono. Ne risulta lo stato «non verificata» e il gate esce con 0 senza `--strict` (punto 11).
5. Un `--suite` con un file assente o malformato esce con un errore esplicito, mai con un falso verde.

## Limiti
- I file Non toccati del punto 1 restano invariati: `formal/properties.json`, `formal/tla/`, `formal/z3/`, i due test formali, `install.cjs`, `icm.cjs`, `delivery.cjs`, `validate-agent-brief.cjs`, `CLAUDE.md`.
- `docs/confronto-formale.md` appartiene alla fase 05. Qui le misure per le righe D5 e D-check (tempi dei modelli, esito) vanno solo nell'handoff.
- Nei nuovi test non sono ammessi `skip`, `todo` e `only`. Fa eccezione uno skip condizionato a win32 o all'assenza degli strumenti formali, con la condizione scritta sulla stessa riga.
- Se una fase successiva deve cambiare `rules.cjs`, questa fase si riapre.

## Criteri di accettazione
- `node --test tests/formal-ts-quality.test.cjs` è verde.
- `node formal/gate.cjs --suite formal/suites/ts-quality.json` esce con 0. Il report contiene T01 e T02, ciascuno con modello e mutanti `ok`, e in tutto 6 casi TLC e 8 query.
- L'handoff contiene la riga Dryer e il log delle azioni. La ricevuta è valida con il test mirato.

## Criterio di arresto
Fermati quando i criteri sono verdi. Se emergono una contraddizione tra i punti 7 e 12 o uno strumento formale assente, restituisci BLOCCATO con l'evidenza.
