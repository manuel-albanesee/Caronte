# Decisione: nota sul formato di INPUT_FILES nel diniego (base b08f380)

Prodotta da decisione-opus. Le due precisazioni in D1 e D3 (metadati solo a inizio riga, riuso di FENCE_LINE e closesFence) vengono dalla rilettura dell'orchestratore, registrate anche nel contratto di 01.

D1 Condizione. La nota compare solo se valgono tutte: il brief è negato; la raccolta è partita (niente struttura illeggibile, sezioni mancanti o vuote, indice FSR o profilo escluso); `meta !== SKIP`; INPUT_FILES è assente con lo stesso test di `checkInputFiles`; in INPUT almeno una riga libera cita un file.
Una riga libera non è un metadato (`/^[A-Z][A-Z_]+:/`, senza spazi iniziali come per `inputMetadata`: una riga rientrata `  INPUT_FILES: prova.py` è quindi libera) e non sta in un blocco ``` o ~~~. Un file è un token preceduto da inizio riga, spazio, virgolette o `(`, nella forma `[percorso/]nome.ext`, con ext di 2-5 caratteri minuscoli e alfanumerici che inizia con una lettera.

D2 Testo esatto: `Se indichi i file, usa INPUT_FILES: ` + JSON.stringify([primo file citato]) + ` a inizio riga.` Nel caso reale: `Se indichi i file, usa INPUT_FILES: ["prova.py"] a inizio riga.`

D3 Funzioni nuove in validate-agent-brief.cjs, accanto a `classNote`:
```js
// INPUT_FILES assente ma INPUT cita un file fuori da metadati e blocchi di codice: nota solo informativa.
const FILE_TOKEN = /(?:^|[\s"'`(])((?:[\w.:-]+[\\/])*[\w-]+\.[a-z][a-z0-9]{1,4})(?=$|[\s"'`),;:.])/;
```
`citedFile(text)` restituisce il primo file citato in una riga libera, oppure null, e riusa `FENCE_LINE` e `closesFence(mark, fence)` come fa `inputMetadata`.
`inputFilesNote(meta, input)` restituisce `[]` se `meta === SKIP`, se `meta.INPUT_FILES !== undefined` o se `citedFile` è null; altrimenti il testo di D2 in un array.

D4 In `collectProblems` cambia solo l'ultima riga:
```js
return { problems: errors.map(e => e.message), notes: notes.concat(inputFilesNote(meta, st.sections.INPUT)) };
```
Prima la nota sulle classi, poi questa. `denyText`, `validate`, `checkInputFiles`, primo messaggio, error.reason e telemetria non cambiano.

Alternative scartate:
- Nota per ogni INPUT_FILES assente: cambierebbe molte attese `notes: []` e farebbe rumore.
- Solo la stringa INPUT_FILES non a inizio riga: non copre `file prova.py`.
- Nota in `denyText`: perde `meta`, SKIP e lo stato della raccolta.
- Esempio fisso: fuorviante per altri file.
- INPUT_FILES obbligatorio: il campo è facoltativo.

File esatti: `.claude/hooks/validate-agent-brief.cjs`, `tests/brief-errori.test.cjs`, `previous-files.json` (in coda a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]` l'impronta `cafb5205881780344c30601595ca844d521fb114da074155f8b570585b2f080b`). Seconda fase: `CHANGELOG.md`.

Test nuovi (FILES_NOTE = testo di D2 con prova.py):
- T13 caso reale, `event('ecc:python-reviewer', { INPUT: 'file prova.py', VINCOLI: 'sola lettura' })`: `validate` lancia un errore che inizia con ECC_QUERY_ERROR; `deny` è `ECC_QUERY_ERROR + ' Correggi insieme anche: 1) ' + ROUTING_ERROR + ' Nota: ' + NOTE_ALL + ' ' + FILES_NOTE + TAIL`; `extraProblems` dà `{ problems: [ECC_QUERY_ERROR, ROUTING_ERROR], notes: [NOTE_ALL, FILES_NOTE] }`.
- T14 non a inizio riga: `leggi INPUT_FILES: ["prova.py"]` e la riga rientrata `  INPUT_FILES: prova.py` (dopo una prima riga di testo) danno la nota con prova.py.
- T15 nota da sola: `ricerca-haiku`, INPUT `FSR + '\nleggi src/a.js'`, VINCOLI `sola lettura\nROUTING: ricerca` dà la sola nota con `["src/a.js"]`; un percorso Windows (`C:\x\prova.py`) dà un esempio che è JSON valido.
- T16 nessuna nota (`notes` esatte): file solo dentro un blocco ``` o ~~~; file solo in righe metadato; prosa `ad es. e.g. versione 1.2`; metadato duplicato insieme a `file prova.py`; sezioni mancanti; profilo `ricerca-web-haiku`; errore fsr_index.

Attese esistenti che cambiano: nessuna (T1-T12 confrontati uno per uno: INPUT 'nessuno', INPUT_FILES presente, solo metadati oppure raccolta non partita).

Criteri di accettazione:
- A1 T13-T16 passano; T1-T12 passano e il diff dei test contiene solo aggiunte.
- A2 `validate` e `checkInputFiles` identici; la nota compare solo dentro `notes`.
- A3 Gli altri sette test che leggono il diniego passano senza modifiche (altrimenti BLOCCATO).
- A4 `previous-files.json` ha l'impronta in coda.
- A5 Mutator light: nessun sopravvissuto in `citedFile` e `inputFilesNote`, oppure motivato come equivalente.

Test mirati: `node --test tests/brief-errori.test.cjs tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/architect-profile.test.cjs tests/routing.test.cjs tests/isolation-notice.test.cjs tests/chain-profile.test.cjs tests/install-distribution.test.cjs`
