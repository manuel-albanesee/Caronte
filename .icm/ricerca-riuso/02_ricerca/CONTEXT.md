# 02_ricerca - ricerca dei componenti da riusare (F2)

Run `ricerca-riuso-001`. Base: c785fa4, o il commit che registra la catena. Precondizione: 01_simboli valida. Disegno in `.icm/ricerca-riuso/input/decisione.md`: leggi i punti 2 (CLI), 3 (API di reuse-search), 4 (punteggio, costanti e glossario), 5 (confini) e 7 (R1-R17). Leggi anche l'handoff di 01. Budget: 12 turni.

## Obiettivo

Creare `tools/ptc-local/reuse-search.cjs`, con elenco dei file, indice, punteggio, formati e CLI sotto `require.main === module`, e i test R1-R17 in `tests/reuse-search.test.cjs`, con TDD (ub-mode).

## Scelte confermate

- Export esatti del punto 3: `parseArgs, splitIdent, stem, wordsOf, queryConcepts, keepFile, listFiles, readSource, buildIndex, usageOf, docFreq, scoreEntry, threshold, rank, formatText, formatJson, search, main, GLOSSARY, LIMITS`.
- Uscite e messaggi esatti del punto 2:
  - uscita 0 con almeno un risultato o con `--help`;
  - uscita 1 senza risultati;
  - uscita 2 per un errore d'uso;
  - uscita 3 per un errore d'ambiente o interno;
  - ogni messaggio su stderr inizia con `reuse-search: `;
  - testo entro 2048 byte e JSON entro 16384 byte.
- Pesi, `threshold(N) = 1.95 * ln(N + 1)` e glossario sono quelli iniziali del punto 4. Li ritara la fase 03, non questa.
- Confini del punto 5:
  - si parte da `git ls-files`, con la visita delle cartelle come ripiego;
  - sono esclusi i segmenti del punto 5;
  - tetti di 5000 file, 262144 byte per file e 33554432 byte in totale;
  - nessuna scrittura e nessuna esecuzione dei file letti.
- `inside()` copiata da `ptc-local.cjs:236` è una duplicazione dichiarata: va motivata nell'handoff, non eliminata toccando ptc-local.cjs.
- La dichiarazione delle funzioni viene da `tools/ptc-local/js-symbols.cjs` (fase 01), senza modificarlo. Se serve un cambiamento, BLOCCATO.

## Chi scrive cosa

- Il worker (ecc-tdd-guide) scrive soltanto `tools/ptc-local/reuse-search.cjs` e `tests/reuse-search.test.cjs`.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta, ed esegue crapper, dryer e mutator.
- Il worker restituisce il testo dell'handoff, `output/ricerca-riuso-001/handoff.md`, con il log Keep a Log e la riga Dryer, in cui `inside()` è motivata.
- Vietati, punto 1 «Non toccati»: delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs, install.cjs, ptc-local.cjs, js-deps.cjs, CLAUDE.md, refactoring.md e bug-fix.md. Anche js-symbols.cjs e il suo test restano invariati.

## File esatti

- Nuovi: `tools/ptc-local/reuse-search.cjs` e `tests/reuse-search.test.cjs`.
- Test mirato: `node --test tests/reuse-search.test.cjs`. Il verify riesegue anche `tests/js-symbols.test.cjs`.

## Criteri di accettazione

1. R1-R17 del punto 7 passano usando solo cartelle temporanee, senza dipendere dal repository reale.
2. CRAP < 10.
3. Mutator light: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/reuse-search.test.cjs" tools/ptc-local/reuse-search.cjs`. I sopravvissuti vanno uccisi o motivati.
4. Il verify controlla:
   - tutti gli export;
   - `--help` esce con 0;
   - senza argomenti esce con 2 e `reuse-search: obiettivo mancante`;
   - `--limit 0` esce con 2 e `reuse-search: --limit deve essere un intero da 1 a 5`;
   - un'opzione ignota esce con 2 e `reuse-search: opzione sconosciuta: --zzz`;
   - `--root` inesistente esce con 3 e `reuse-search: radice non leggibile`;
   - entrambi i file di test;
   - la ricevuta di qualità.

## Casi limite

- Nei test i percorsi temporanei confrontati con quelli reali passano da `fs.realpathSync.native`, perché su Windows la cartella temporanea può avere un nome corto. Si usano percorsi con `/` (R17).
- R11 symlink: il test si salta solo se `symlinkSync` è negato.
- R15: nessun file indicizzato viene eseguito.

## Criterio di arresto

Ti fermi quando R1-R17 e js-symbols passano. Se un requisito del punto 2, 4 o 5 è contraddittorio, restituisci BLOCCATO e citi le righe.
