# Handoff 01_correzioni (Keep a Log)

## Added
- ptc-local.cjs: espansione graffe `{a,b}` (annidate ammesse) in `globRegex` tramite `expandBraces`; esportata `MAX_BRACE_ALTERNATIVES` = 64.
- compile-recipe.cjs: `CONSTRAINTS` (dati per ricetta e argomento) e `describeConstraint`, esportati.
- tests/ptc-glob-braces.test.cjs (nuovo): semplice, annidata, ordine, errori, limite 64/65, ricetta grep_count.
- tests/ptc-run-desc.test.cjs: formato con vincoli e coerenza con il check.

## Changed
- `optInt`/`optEnum` inline nella TABLE sostituiti da `optC(req, ricetta, arg)` che legge `CONSTRAINTS`.
- `runDescription` genera `id(arg=vincolo,...)` dai vincoli (es. `grep_count(pattern,glob,unit=lines|occurrences,limit=1-100)`).

## Scelte
- Semantica graffe: ogni gruppo si espande in alternative; le alternative vuote (`{,y}`) sono ammesse. Errori E_TOOL: `{` non chiusa, `}` orfana, `{}` vuota, `{x}` senza virgola, oltre 64 alternative (conteggio del prodotto finale, controllato anche sui passaggi intermedi). Il ramo "base e un file" di matchFiles non e toccato.
- Le alternative diventano una sola regex `^(?:r1|r2)$`: l'ordine dei risultati resta quello della visita ordinata.
- `format=iso8601` incluso nei vincoli di log_summary (il messaggio d'errore resta quello esistente).

## Byte descrizione (stima, nessuna shell)
- Prima: 686 caratteri, canonical 1370 byte. Aggiunte: 6+24+5+10+9+9 = circa 63 byte, quindi circa 1433 byte (< 1448) e circa 750 caratteri (< 1500).
- `BYTES_BEFORE` non alzato; da confermare con il test.

## Mutanti equivalenti
- readBraceGroup `i < p.length` -> `<=`: p[length] e undefined, nessun effetto.
- expandBraces `close < open` -> `<=`: gli indici di `{` e `}` non coincidono mai.
- Test aggiunti per i messaggi "vuoto"/"senza virgola" e per pattern vuoto, 201 e 200 caratteri. Se lo schema del piano intercetta la stringa vuota prima di globRegex, il caso va spostato su ricetta/step che arriva a globRegex.

## Non eseguito
- Nessun test eseguito (niente shell); mutator e crapper a carico dell'orchestratore.
