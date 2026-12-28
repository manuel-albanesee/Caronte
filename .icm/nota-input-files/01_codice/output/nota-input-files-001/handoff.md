# Handoff 01_codice: nota sul formato di INPUT_FILES

## Esito

Completato. I test mirati della decisione passano: 238 test, 238 passati, 0 falliti (otto file del piano). Il file `tests/brief-errori.test.cjs` conta 19 test, tutti passati (T13-T16 nuovi, T1-T12 invariati).

## File

- `.claude/hooks/validate-agent-brief.cjs`: aggiunti `FILE_TOKEN`, `METADATA_LINE`, `freeLines`, `citedFile`, `inputFilesNote` accanto a `classNote`; in `collectProblems` cambia solo l'ultima riga (nota sulle classi, poi la nota sui file). `validate`, `checkInputFiles` e `denyText` non sono toccati.
- `tests/brief-errori.test.cjs`: solo righe aggiunte in coda (T13, T14, T15, T16 e due helper).
- `previous-files.json`: impronta `cafb5205...080b` in coda a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]`; formattazione preservata (la riga precedente riceve la virgola).

## Log di azioni e motivi

- Scritti prima i test T13-T16: T13, T14 e T15 fallivano, T16 passava già (casi di assenza della nota). Motivo: TDD.
- Implementate le funzioni di D3. `closesFence` e `FENCE_LINE` sono riusati come in `inputMetadata`; il regex dei metadati è una costante sola (`METADATA_LINE`) e `FILE_TOKEN` è quello della decisione.
- `freeLines` separa la scansione dei blocchi da `citedFile`, per tenere le funzioni corte (CRAP sotto 10).
- Un caso di T14 falliva per un errore del test, non del codice: un blocco ``` all'inizio di INPUT sta sulla stessa riga di `INPUT:` e non è una recinzione. Ho anteposto una riga di testo.
- Estensioni coperte nei test: `prova.python` (6), `prova.c` (1) e `prova.PY` escluse; `prova.p1` (2) e `prova.pytho` (5) ammesse.
- Primo giro del mutator (light): un sopravvissuto in `freeLines` (`mark[1]` in `mark[0]`), non equivalente. Aggiunto in T14 un blocco aperto con il linguaggio; al secondo giro nessun sopravvissuto nelle funzioni toccate.
- Crapper: `freeLines` 6, `inputFilesNote` 4, `citedFile` 3, tutte coperte al 100%.
- Lint: 0 nuovi. Resta un problema vecchio, efaae7da0d52c007 (espressione FENCE_LINE, non toccata).
- `freeLines` ripete lo schema a ciclo di `inputMetadata` ma raccoglie righe invece di metadati; Dryer non la segnala come coppia.

## Dryer

Dryer: 0 coppie toccate, 0 motivate, 177 non toccate, log d94f8e278d4c

## Limiti

- Mutator light: i sopravvissuti fuori dalle funzioni toccate restano per il giro completo finale. Suite completa non eseguita in locale.
- `CHANGELOG.md` è della seconda fase, non toccato.
- Nessun commit.
- Il token file non riconosce nomi senza estensione o con estensione maiuscola o di una sola lettera (per decisione).
