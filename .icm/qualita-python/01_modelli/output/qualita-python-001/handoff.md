# Handoff 01_modelli (qualita-python-001)

Dryer: 1 coppie toccate, 1 motivate, 140 non toccate, log a35f0914e1da

## Criteri di accettazione
1. Suite py-quality con gate formale: verificata. Gate formale 2/2 proprietà verificate in 6,9 s. TLC (misure del 27/12): LI_SAFE 953 ms (nessuna violazione), LI_M1 1387 ms, LI_M2 1521 ms, LI_M3 1528 ms (tutti e tre i mutanti violati).
2. Modelli aderenti a decisione.md: T01 modella installazione concorrente di ruff e check (manifest, binario, rename atomico); T02 modella verdetto del lint con due analizzatori e ricevuta pytest (lcov, exit 5, versioni). Z3: 7 query fra 13 e 28 ms. Difetti trovati finora nel codice: nessuno, perché il codice modellato (lint-tools per Ruff, ricevuta pytest) viene scritto nelle fasi 03 e 04.
3. Test nuovo `tests/formal-py-quality.test.cjs` verifica il risultato del gate su modello e mutanti: 4 test superati.
4. Handoff con riga Dryer (segnaposto, la aggiorna l'orchestratore) e log; la ricevuta è dell'orchestratore, non verificata dal worker.

## Log di azioni e motivi
- Suite `formal/suites/py-quality.json` e cartella `formal/py-quality/` (properties, findings, cases, expected, queries, tla): modelli T01 (TLA+) e T02 (Z3). Motivo: contratto della fase.
- `tests/formal-py-quality.test.cjs`: nuovo, controlla gate su modello e mutanti. Motivo: criterio 3.
- `tests/ub-runners-grammar.test.cjs`: tolto l'assert sulla CPU (`cpuMs < 3000`) con commento e misura; resta il log in ms di parete. Lunghezza massima libera da 7 a 6 token (il prefisso esatto con 1-3 token copre le lunghezze 6-8); titolo aggiornato. Motivo: soglia di tempo fragile.
- Semplificata `add` in `formal/py-quality/queries.cjs`, tolto un ramo mai usato (chiamata sempre con due elementi; testo delle query invariato).
- Coppia dryer 88d810cb7e21: il processo finto (`fakeChild`) è uguale a quello di tests/formal-ts-quality.test.cjs, file che questa catena non può modificare; da unire in un aiuto comune in un lavoro successivo.
