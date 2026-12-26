# 01_simboli - dichiarazioni JavaScript (F1)

Run `ricerca-riuso-001`. Base: c785fa4, o il commit che registra la catena. Precondizione: nessuna fase precedente. Disegno completo in `.icm/ricerca-riuso/input/decisione.md`: leggi i punti 1, 3 (js-symbols) e 7 (S1-S10). Budget: 12 turni.

## Obiettivo

Creare `tools/ptc-local/js-symbols.cjs`, che elenca le dichiarazioni di primo livello di un sorgente JavaScript, e i suoi test S1-S10 in `tests/js-symbols.test.cjs`, con TDD (ub-mode): prima il test rosso, poi il codice.

## Scelte confermate

- Export esatti: `{ declarationsOf, exportedNames, commentAbove, paramsText, closeOf }` (punto 3).
- `declarationsOf(src)` restituisce `[{name, kind, line, endLine, params, exported}]`, con kind `function`, `arrow`, `class` o `method`. Toglie il BOM, usa `tokenize` di `tools/ptc-local/js-deps.cjs` e riconosce le dichiarazioni solo a profondità di graffe 0. Le funzioni annidate, i metodi di classe e il testo dentro stringhe, template o commenti non sono elencati.
- Le righe partono da 1, come i token di js-deps. CRLF e BOM non spostano le righe.
- `commentAbove(lines, line)` riceve un array di righe e il numero di riga, a base 1, della dichiarazione. Unisce con uno spazio i commenti contigui, toglie i marcatori e tronca a 160 caratteri. `commentAbove(['// uno','// due','function f() {}'], 3)` restituisce `'uno due'`.
- `paramsText` tronca a 80 caratteri con `…` e, se le parentesi non sono chiuse, non lancia errori.

## Chi scrive cosa

- Il worker (ecc-tdd-guide) scrive soltanto `tools/ptc-local/js-symbols.cjs` e `tests/js-symbols.test.cjs`.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta. Dopo la revisione esegue crapper, dryer e mutator light.
- Il worker restituisce il testo dell'handoff, `output/ricerca-riuso-001/handoff.md`, con il log Keep a Log e la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.
- Vietati, punto 1 «Non toccati»: delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs, install.cjs, ptc-local.cjs, js-deps.cjs, CLAUDE.md, refactoring.md e bug-fix.md. Fuori dai due file della fase non si scrive niente.

## File esatti

- Nuovi: `tools/ptc-local/js-symbols.cjs` e `tests/js-symbols.test.cjs`.
- Test mirato: `node --test tests/js-symbols.test.cjs`.

## Criteri di accettazione

1. I test S1-S10 del punto 7 sono presenti, girano in memoria e passano con `node --test tests/js-symbols.test.cjs`.
2. CRAP < 10 su ogni funzione del modulo.
3. Mutator light: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/js-symbols.test.cjs" tools/ptc-local/js-symbols.cjs`. Ogni mutante sopravvissuto va ucciso con un test o motivato come equivalente.
4. Il verify controlla:
   - in `a(x) {...}` su 4 righe con una funzione annidata, `a` ha kind function, line 1, endLine 4 ed è esportata;
   - `const b = () => 1` ha kind arrow;
   - `class K {}` ha kind class;
   - non sono elencate né la funzione annidata né una `function` dentro una stringa;
   - con BOM e CRLF la riga resta corretta;
   - il caso `commentAbove` indicato sopra;
   - la ricevuta di qualità.
5. Nessuna scrittura su disco nel modulo.

## Casi limite

- Se un test usa percorsi temporanei e li confronta con percorsi reali, usa `fs.realpathSync.native`: su Windows la cartella temporanea può avere un nome corto (8.3).
- Sintassi rotta o parentesi non chiuse: niente eccezioni, e restituisce ciò che riconosce.

## Criterio di arresto

Ti fermi quando i test S1-S10 passano. Se `tokenize` di js-deps non basta senza modificarlo, restituisci BLOCCATO con l'evidenza: js-deps.cjs non si tocca.
