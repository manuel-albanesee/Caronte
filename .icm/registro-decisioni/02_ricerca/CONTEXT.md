# 02_ricerca - punteggio, sinonimi, superate, uscita testo e JSON

Run `registro-decisioni-001`. Base `13a45ed`. Percorsi e comandi dalla root. Precondizione: 01_formato valida. Disegno in `.icm/registro-decisioni/input/decisione.md`: leggi i punti 2 (CLI, formato testo e JSON), 3 (API e riuso), 4 (punteggio e sinonimi) e 8 (casi 18-25). Leggi l'handoff `.icm/registro-decisioni/01_formato/output/registro-decisioni-001/handoff.md`. Non leggere `.icm/registro-decisioni/input/da-parte.md` e non riportarne il contenuto. Budget: 10 turni.

## Obiettivo

Aggiungere a `tools/ptc-local/decision-search.cjs` la ricerca (`indexDecision, addSynonyms, scoreDecision, replacementOf, searchDecisions, formatText, formatJson`) e i casi 18-25 in `tests/decision-search.test.cjs`, con TDD (ub-mode), senza rompere i casi 1-17.

## Scelte confermate

- Pesi name 3, decision 2, comment 1; formula, soglie (a), (b), (c) e ordine del punto 4. Non si usano `threshold` né `scoreEntry` di reuse-search.
- Riuso: `queryConcepts, wordsOf, stem, docFreq, majorityKnown`. `docFreq` legge `fields.name` e `fields.comment`, quindi `indexDecision` produce `{fields:{name, decision, comment}}`.
- Sinonimi: i 10 gruppi del punto 4, caricati con `wordsOf`. Li ritara solo la fase 03.
- Superate: senza `--all` escluse; se una superata passa la soglia entra la sostituta (`replacementOf`, massimo 10 passi) con `replaces`, punteggio maggiore, senza duplicati. Con `--all` restano entrambe.
- Testo entro 2048 byte, almeno un risultato, description troncata a 160 caratteri con `...`; JSON con lo schema del punto 2.
- La risposta provvisoria della 01 con cartella presente viene sostituita; il suo test si adatta al caso 18.

## Chi scrive cosa

- Il worker (ecc-tdd-guide) scrive solo `tools/ptc-local/decision-search.cjs`, `tests/decision-search.test.cjs` e l'handoff `.icm/registro-decisioni/02_ricerca/output/registro-decisioni-001/handoff.md` (Keep a Log e riga Dryer, con `hasAny` motivata).
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta, rilancia crapper e mutator ed esegue `check`.
- Vietati i file «Non toccati» del punto 1, confrontati con `13a45ed`.

## File esatti

- Modificati: `tools/ptc-local/decision-search.cjs`, `tests/decision-search.test.cjs`.
- Test mirato: `node --test tests/decision-search.test.cjs`.

## Criteri di accettazione

1. Casi 1-25 verdi, solo su cartelle temporanee.
2. CRAP < 10 per ogni funzione.
3. Mutator con il comando della 01 sul modulo; sopravvissuti uccisi o motivati.
4. Il verify, su tre decisioni di prova (una attiva su TLA+ e Z3, una superata e la sua sostituta su archivio SQLite) più un `README.md` con parole civetta, controlla: tutti gli export; `rendere facoltativo Z3` dà un solo risultato con `id`, `file`, `sourceRef` e `scanned.files` 3; testo esatto (intestazione `(1 di 3 file)`, riga risultato, riga `fonte:`, riga finale); caso 18 col messaggio esatto; caso 22 con e senza `--all` e riga `sostituisce:`; `--limit 1`; caso 25 con `scanned.invalid` 1 e invito a `--check`; test mirato e ricevuta.

## Casi limite

- `README.md` non conta tra i file né tra i non validi.
- A parità di concetto vince il titolo (caso 19); un solo concetto noto accanto a parole assenti si scarta (caso 20).
- La catena di `supersedes` si ferma dopo 10 passi senza errore.

## Criterio di arresto

Ti fermi quando i casi 1-25 passano e l'handoff è scritto. Se il punto 4 è contraddittorio con il caso 21 o 22, restituisci BLOCCATO citando le righe.
