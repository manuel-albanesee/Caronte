# Handoff 01_codice - percorso-relativo-001

## Esito
D1-D4 implementate in TDD. `tests/brief-errori.test.cjs`: 23 test, tutti passati. Test mirati della decisione: 242 test, 241 passati, 0 falliti (1 non eseguito, non legato a questa modifica).

## File
- `.claude/hooks/validate-agent-brief.cjs`: `relativeCandidate`, `suggestedPath`, `ceilingGroups`, nuova `classNote`, `inputFilesNote(meta, input, root)`; esportate `relativeCandidate` e `suggestedPath`. `validate`, `checkInputFiles`, `citedFile` invariate.
- `tests/brief-errori.test.cjs`: A1-A4 e T17a-d.
- `previous-files.json`: accodata l'impronta `f98ca30a...8030a` a `sidebarHashes` del hook.

## Attese cambiate
- A1 NOTE_ALL: nuovo testo di D4.
- A2 T4: `includes('haiku con effort low per ricerca, catena')`, titolo adeguato.
- A3 T14 e T15: creati b.js, a.js, prova.p1, prova.pytho, src/a.js nella radice perché la nota esce solo per file esistenti.
- A4 T15: la nota per `C:\x\prova.py` ora è `[]` (percorso Windows esterno, prima confermava il difetto); titolo aggiornato.
- T17a-d aggiunti. T17c prova solo il valore della nota passato a `validate`; il caso con un solo tetto superato senza `;` è omesso.

## Log di azioni e motivi
- Test scritti prima del codice, poi codice come da decisione.
- Caso reale con assoluto nativo non provabile su Linux: coperto da `suggestedPath` (T17a/b) e `relativeCandidate` (T17d).
- Impronta aggiunta a previous-files.json come indicato; l'impronta reale del file (sha256) è `a28629081168ce5758560472b039b260bc2a80f7a71cfa1691e8f3d5114ccb55`, diversa da quella della decisione: l'orchestratore decide se aggiornarla.
- Mutator light: 21 mutanti uccisi su 21 nelle funzioni toccate, nessun sopravvissuto. Crapper: tutte le funzioni toccate sotto 10.
- Lint: 0 nuovi. Resta un problema vecchio, efaae7da0d52c007 (espressione FENCE_LINE, non toccata).
- L'impronta accodata in previous-files.json è quella del file precedente (96ae9bf), come previsto: riconosce le installazioni da aggiornare e non coincide con il file nuovo.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 177 non toccate, log da8cad725c3c

## Limiti
- Nessuna ricevuta di qualità, crapper o mutator eseguiti (compito dell'orchestratore).
- Suite completa non eseguita. Nessun commit.
