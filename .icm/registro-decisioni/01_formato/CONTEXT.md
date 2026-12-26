# 01_formato - formato dei file decisione e CLI di base

Run `registro-decisioni-001`. Base `13a45ed`. Percorsi e comandi dalla root. Disegno in `.icm/registro-decisioni/input/decisione.md`: leggi i punti 1 (file), 2 (CLI e messaggi), 3 (API), 5 (controlli 1-31), 8 (casi 1-17) e 10. Non leggere `.icm/registro-decisioni/input/da-parte.md` e non riportarne il contenuto: è il controllo della fase 04. Budget: 10 turni.

## Obiettivo

Creare `tools/ptc-local/decision-search.cjs` con front matter, sezioni, controlli di formato, `--check`, argomenti, errori d'uso e uscite, e i casi 1-17 in `tests/decision-search.test.cjs`, con TDD (ub-mode).

## Scelte confermate

- Export di questa fase: `parseFrontMatter, splitSections, checkName, checkFields, checkSections, checkLinks, loadDecisions, checkAll, formatCheck, parseArgs, execute, main`. Le funzioni di ricerca (`indexDecision, addSynonyms, scoreDecision, replacementOf, searchDecisions, formatText, formatJson`) arrivano nella 02, non qui.
- Ricerca esclusa: con un argomento valido e la cartella assente risponde già col messaggio del punto 2 e uscita 1. Con la cartella presente basta uscita 1 col messaggio «nessuna decisione pertinente» del punto 2, coperta da un test che la 02 adatterà.
- Messaggi, prefisso `decisioni: ` su stderr per 2 e 3, righe `docs/decisioni/<file>: <messaggio>` e riepilogo esattamente come nel punto 2, anche con `--root`.
- Riuso da `reuse-search.cjs` solo delle funzioni del punto 3 (`queryConcepts` serve per «argomento senza termini utili»); duplicazioni ammesse solo quelle dichiarate nel punto 3.
- Limiti di lettura del punto 2: 500 file, 8192 byte, `lstat`, `README.md` escluso, nessuna scrittura.

## Chi scrive cosa

- Il worker (ecc-tdd-guide) scrive solo `tools/ptc-local/decision-search.cjs`, `tests/decision-search.test.cjs` e l'handoff `.icm/registro-decisioni/01_formato/output/registro-decisioni-001/handoff.md` con log Keep a Log e riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta, rilancia crapper e mutator ed esegue `check`.
- Vietati, punto 1 «Non toccati»: reuse-search.cjs, js-symbols.cjs, install.cjs, delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs (il verify li confronta con `13a45ed`).

## File esatti

- Nuovi: `tools/ptc-local/decision-search.cjs`, `tests/decision-search.test.cjs`.
- Test mirato: `node --test tests/decision-search.test.cjs`.

## Criteri di accettazione

1. Casi 1-17 del punto 8 verdi, solo su cartelle temporanee.
2. CRAP < 10 per ogni funzione.
3. Mutator: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/decision-search.test.cjs" tools/ptc-local/decision-search.cjs`; sopravvissuti uccisi o motivati.
4. Il verify controlla export, caso 3 (CRLF, valore con `:`), nomi dei casi 1-2, ogni errore d'uso con messaggio esatto, uscita 3 con radice inesistente, cartella assente (ricerca 1, check 0), `README.md` ignorato, `x.txt`, front matter assente, id duplicato su entrambi i file, riepilogo con problemi, `--check --json`, il test mirato e la ricevuta di qualità.

## Casi limite

- `parseFrontMatter` può restituire `fields` come oggetto o `Map`.
- Percorsi temporanei passati da `fs.realpathSync.native`; symlink: il test si salta solo se `symlinkSync` è negato.
- «argomento oltre 300 caratteri» si valuta prima dei termini utili.

## Criterio di arresto

Ti fermi quando i casi 1-17 passano e l'handoff è scritto. Se i punti 2, 3 o 5 si contraddicono, restituisci BLOCCATO citando le righe.
