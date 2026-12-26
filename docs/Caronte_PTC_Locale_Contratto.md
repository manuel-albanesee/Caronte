# Contratto della PTC locale di Caronte

Contratto della fase 01 (`.icm/ptc-locale/01_contratto`). Descrive come ricreare in locale il comportamento del programmatic tool calling (PTC) senza Messages API, con un piano JSON dichiarativo interpretato da un runner. Questa fase è solo documentazione: nessun codice, nessun test. Il contratto è la fonte per le fasi 02 (runner), 03 (misura) e 04 (skill e distribuzione).

Decisioni già prese dall'utente (2026-12-17): niente Messages API, niente chiave e niente costo separato; il modello scrive un piano, non codice; nella v1 il runner lo invocano il coordinatore e i worker che hanno Bash; le chiamate interne devono poter entrare nel budget del coordinatore. Base: `docs/Caronte_Programmatic_Tool_Calling.md` e `docs/Caronte_Piano_Integrazione_PTC.md`.

## 1. Scopo e corrispondenza con la PTC

Scopo: far eseguire in un solo comando una sequenza di letture e aggregazioni sul repository, restituendo al contesto solo il risultato finale e non i valori intermedi.

| Concetto PTC | Equivalente locale |
|---|---|
| `code_execution` (codice Python del modello) | interprete del piano JSON (nessun codice del modello viene eseguito) |
| `allowed_callers` | whitelist chiusa dei tool esposti (sezione 4) |
| `asyncio.gather` | passi indipendenti e `each` (fan-out su una lista); l'esecuzione è comunque sequenziale e ordinata |
| `tool_result` interni | valori intermedi tenuti in memoria, mai stampati |
| container | nessuno: esecuzione senza stato, un processo per piano |
| timeout di 270 s | `deadlineMs` (default molto più basso, sezione 5) |
| output finale al modello | unico testo stampato su stdout |

Non viene riprodotto: la Messages API, il container con stato e il riuso tra richieste, i tool MCP e client arbitrari, il codice libero (Python o JS), la rete, la scrittura. Il risparmio non è garantito: la guida dell'utente riporta circa +8% sui compiti semplici (dato del fornitore, non verificato) e Caronte usa pochi tool per sessione. La fase 03 lo misura.

## 2. Grammatica

Il piano è un oggetto JSON (UTF-8, massimo 65536 byte).

```json
{
  "version": 1,
  "limits": { "maxCalls": 50, "deadlineMs": 10000, "maxOutputBytes": 16384 },
  "steps": [
    { "id": "docs", "tool": "glob", "args": { "pattern": "docs/*.md" } },
    { "id": "heads", "tool": "readFile", "each": "docs", "as": "f",
      "args": { "path": { "ref": "f" }, "startLine": 1, "endLine": 1 } },
    { "id": "sorted", "op": "sort", "from": "heads", "by": [{ "field": "path" }] }
  ],
  "output": "sorted"
}
```

Campi:

- `version`: intero, deve valere 1.
- `limits`: facoltativo; può solo abbassare i default e non superare i tetti (sezione 5).
- `steps`: lista ordinata e non vuota (massimo 50 passi). Ogni passo ha un `id` univoco (`^[a-zA-Z][a-zA-Z0-9_]{0,31}$`) ed è o una chiamata a tool, o un'operazione, o un passo `values`, mai una combinazione.
- Chiamata a tool: `tool` (nome della whitelist), `args` (oggetto). Con `each: <id>` e `as: <nome>` il tool viene chiamato una volta per elemento della lista prodotta dal passo `<id>`; l'elemento è referenziabile come `as`. Il risultato del passo è la lista dei risultati, nello stesso ordine della lista di partenza. Ogni chiamata del fan-out conta in `maxCalls`.
- Operazione: `op` (sezione 3), `from` (id di un passo precedente) e i parametri dell'operazione. Solo per `concat`, `from` è una lista non vuota di riferimenti (`"a"` o `"b.items"`); per ogni altra operazione `from` resta una stringa e una lista è `E_SCHEMA`.
- Passo `values`: `{ "id": "runs", "values": [ ... ] }`, solo le chiavi `id` e `values`. `values` è un array non vuoto di al massimo 200 elementi JSON; il valore del passo è l'array stesso. Costa 0 chiamate (non conta in `maxCalls`, nessuna riga in `calls`). Combinarlo con `tool` o `op`, o fornire un array vuoto, non array o oltre 200 elementi, è `E_SCHEMA`. `each` resta invariato: accetta solo l'id di un passo e `as` è obbligatorio.
- Riferimento: `{ "ref": "id" }` oppure `{ "ref": "id.campo.0" }` (percorso con punti; indici numerici per le liste). Un riferimento può puntare solo a un passo che lo precede, oppure al nome `as` del passo corrente. Così i cicli sono impossibili per costruzione.
- `output`: id del passo il cui valore viene restituito, serializzato in JSON canonico (sezione 7).

Regole di validazione (errore `E_SCHEMA` o `E_REF`, nessuna chiamata eseguita se la validazione fallisce):

- campi ignoti a qualsiasi livello: `E_SCHEMA`;
- `id` duplicati o non conformi: `E_SCHEMA`;
- `tool` o `op` fuori whitelist: `E_SCHEMA`;
- `ref`, `from`, `each` o `output` verso id sconosciuto o successivo: `E_REF`;
- `each` su un passo che non produce una lista: `E_REF` in validazione se noto, altrimenti `E_TOOL` a runtime;
- `limits` oltre i tetti: `E_SCHEMA`;
- piano più grande di 65536 byte: `E_SCHEMA`.

Schema (JSON Schema draft 2020-12, sintesi della forma; i controlli sui riferimenti e sui limiti restano al validatore):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["version", "steps", "output"],
  "properties": {
    "version": { "const": 1 },
    "limits": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "maxCalls": { "type": "integer", "minimum": 1, "maximum": 200 },
        "deadlineMs": { "type": "integer", "minimum": 100, "maximum": 30000 },
        "maxOutputBytes": { "type": "integer", "minimum": 256, "maximum": 65536 }
      }
    },
    "steps": { "type": "array", "minItems": 1, "maxItems": 50, "items": { "$ref": "#/$defs/step" } },
    "output": { "$ref": "#/$defs/id" }
  },
  "$defs": {
    "id": { "type": "string", "pattern": "^[a-zA-Z][a-zA-Z0-9_]{0,31}$" },
    "ref": { "type": "object", "additionalProperties": false, "required": ["ref"],
             "properties": { "ref": { "type": "string" } } },
    "step": {
      "type": "object",
      "required": ["id"],
      "properties": {
        "id": { "$ref": "#/$defs/id" },
        "values": { "type": "array", "minItems": 1, "maxItems": 200 },
        "tool": { "enum": ["listDir", "glob", "readFile", "grep", "stat", "icmStatus"] },
        "args": { "type": "object" },
        "each": { "$ref": "#/$defs/id" },
        "as": { "$ref": "#/$defs/id" },
        "op": { "enum": ["filter", "pick", "sort", "unique", "group", "count", "take", "flatten", "lines", "concat"] },
        "from": { "oneOf": [ { "type": "string" }, { "type": "array", "minItems": 1, "items": { "type": "string" } } ] }
      },
      "oneOf": [
        { "required": ["tool", "args"], "not": { "anyOf": [ { "required": ["op"] }, { "required": ["values"] } ] } },
        { "required": ["op", "from"], "not": { "required": ["tool", "values"] } },
        { "required": ["values"], "not": { "anyOf": [ { "required": ["tool"] }, { "required": ["op"] } ] } }
      ],
      "dependentRequired": { "each": ["as"], "as": ["each"] }
    }
  }
}
```

I parametri specifici di ogni `tool` e di ogni `op` (sezioni 3 e 4) li valida il runner con tabelle chiuse; i campi non previsti sono `E_SCHEMA`.

## 3. Operazioni

Insieme chiuso. Ogni operazione prende il valore del passo `from` e produce un nuovo valore. Niente regex, niente espressioni, niente funzioni del modello.

| Operazione | Input | Parametri | Output | Esempio di una riga |
|---|---|---|---|---|
| `filter` | lista di oggetti | `where` | sottolista, ordine invariato | `{"id":"a","op":"filter","from":"m","where":{"field":"count","cmp":"gt","value":0}}` |
| `pick` | oggetto o lista di oggetti | `fields` (lista di nomi) | oggetti con solo quei campi, chiavi ordinate | `{"id":"a","op":"pick","from":"m","fields":["path","line"]}` |
| `sort` | lista | `by`: lista di `{field, order: "asc"\|"desc"}` | lista ordinata, ordine stabile | `{"id":"a","op":"sort","from":"m","by":[{"field":"count","order":"desc"},{"field":"path"}]}` |
| `unique` | lista | `field` facoltativo | lista senza duplicati (primo vince) | `{"id":"a","op":"unique","from":"m","field":"path"}` |
| `group` | lista di oggetti | `by` (campo), `aggregates` | lista di gruppi `{key, ...aggregati}` ordinata per `key` | `{"id":"a","op":"group","from":"m","by":"path","aggregates":{"n":{"fn":"count"}}}` |
| `count` | lista, oggetto o stringa | nessuno | intero (elementi, chiavi, righe) | `{"id":"a","op":"count","from":"m"}` |
| `take` | lista | `n` (intero 0..1000) | primi `n` elementi | `{"id":"a","op":"take","from":"m","n":10}` |
| `flatten` | lista di liste | nessuno | lista piatta di un livello | `{"id":"a","op":"flatten","from":"m"}` |
| `concat` | liste o valori | `from`: lista non vuota di riferimenti (unica operazione con `from` a lista) | lista unica: gli elementi delle liste, un elemento per ogni valore non lista, nell'ordine dato, senza deduplicare, massimo 1000 | `{"id":"a","op":"concat","from":["x","y.items"]}` |
| `lines` | stringa | `start`, `end` (1-based, inclusi) | lista di `{n, text}` | `{"id":"a","op":"lines","from":"t","start":1,"end":1}` |

Dettagli:

- `filter.where` è un predicato `{field, cmp, value}` oppure `{all:[...]}` / `{any:[...]}` (annidabili fino a profondità 3). `cmp` ammessi: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in` (valore: lista), `contains`, `startsWith`, `endsWith` (solo stringhe, sensibili alle maiuscole), `exists` (valore booleano). `field` accetta percorsi con punti. Confronti tra tipi diversi: falso, mai errore (tranne `E_TOOL` se `from` non è una lista).
- `sort` confronta per code unit UTF-16 le stringhe e numericamente i numeri; valori mancanti per ultimi; i pari merito mantengono l'ordine di ingresso.
- `group.aggregates`: mappa nome -> `{fn, field}` con `fn` in `count`, `sum`, `min`, `max`, `first` (`count` non vuole `field`). `sum`, `min`, `max` su non numeri danno `E_TOOL`.
- `lines` su un valore non stringa: `E_TOOL`. Il default di `end` è l'ultima riga; il massimo di righe restituite è il tetto di elementi per lista (sezione 5).
- Il risultato di ogni operazione che supera il tetto di elementi per lista viene troncato in modo deterministico (sezione 5).

## 4. Tool esposti

Solo lettura e solo dentro la root del progetto. I percorsi sono relativi alla root, con separatore `/`. Ogni chiamata passa dai controlli della sezione 6.

| Tool | Argomenti | Output |
|---|---|---|
| `listDir` | `path` | `{path, entries:[{name, type:"file"\|"dir"\|"symlink", size}], truncated}` |
| `glob` | `pattern` (solo `*`, `**`, `?`), `path` facoltativo | `{matches:[path], truncated}` |
| `readFile` | `path`, `startLine`, `endLine` facoltativi | `{path, text, startLine, endLine, totalLines, truncated}` |
| `grep` | `pattern` (regex, massimo 200 caratteri), `path` o `glob`, `maxPerFile` facoltativo | `{matches:[{path, line, text}], truncated}` |
| `stat` | `path` | `{path, type, size}` oppure `{path, exists:false}` |
| `icmStatus` | `run` (percorso del manifest) | `{runId, next, stages:[{id, ok, reason}]}` |

Ordinamento garantito: `listDir` per `name`, `glob` per percorso, `grep` per percorso e poi numero di riga, tutti per code unit. `stat` non restituisce `mtime` (non deterministico). `readFile` normalizza `\r\n` e `\r` in `\n` e rimuove il BOM; `startLine`/`endLine` sono 1-based e inclusivi.

Esempio `listDir`:

```json
{ "path": "docs", "entries": [
  { "name": "Caronte_PTC_Locale_Contratto.md", "type": "file", "size": 21874 },
  { "name": "Caronte_Programmatic_Tool_Calling.md", "type": "file", "size": 9312 } ], "truncated": false }
```

Esempio `grep` (pattern `maxReads`, glob `.claude/**/*.cjs`):

```json
{ "matches": [
  { "path": ".claude/routing/policy.cjs", "line": 330, "text": "return policy.coordinator?.[policy.mode] || { maxEditLines: Infinity, maxEditFiles: Infinity, maxReads: Infinity };" } ],
  "truncated": false }
```

Errori dei tool: percorso fuori root o in denylist `E_PATH_DENIED`; file assente o directory al posto di file `E_TOOL`; file oltre la dimensione massima `E_TOOL` (o `truncated` se è `readFile` con intervallo); regex non valida o oltre il limite `E_TOOL`.

`grep` usa il motore `RegExp` di Node con flag fissi, senza flag scelti dal modello. Il rischio ReDoS è residuo: lo mitigano la lunghezza massima del pattern, la dimensione massima per file e `deadlineMs`, ma non lo eliminano (un'espressione catastrofica blocca il thread fino alla scadenza del processo; vedi sezione 6 per la scelta di terminarlo da un orologio esterno).

Valutazione dei moduli esistenti (letti, non modificati):

- `icmStatus`: INCLUSO. `.claude/routing/icm.cjs` esporta `loadRun(root, name)` e `status(run)` (riga 184). `status` legge solo manifest e file di stato con `fs`, valuta `valid()` e non esegue verify: nessun processo figlio. Il modulo importa `spawnSync`, ma lo usa solo in `check`, che il runner non chiama. Firma interna: `status(loadRun(root, run))`. Il runner restituisce una proiezione ridotta (`runId`, `next`, `stages[{id, ok, reason}]`) per tenere piccolo l'output. `icm.cjs` ha già la propria validazione dei percorsi (`filePath`), ma il runner applica comunque la sezione 6 al percorso `run`. I file `.state-*` li legge il modulo, non il modello.
- `fsrSearch`: FUORI SCOPO. `.claude/routing/fsr-index.cjs` esporta solo `startIndexing`, `fsrHome`, `fsrPython`, e `startIndexing` avvia Python con `spawn`; `fsr-mcp.cjs` esporta solo configurazione (`SERVER`, `READ_TOOLS`, `serverEntry`, merge) del server MCP. Non esiste una funzione di ricerca richiamabile come modulo senza processo figlio o client MCP. Condizione per riprenderlo: un'API in-process di ricerca nell'indice, senza processi figli (sezione 14).

Fuori dalla whitelist: git, rete, scrittura, variabili d'ambiente, processi figli.

## 5. Limiti

| Limite | Default | Tetto massimo | Motivo |
|---|---|---|---|
| `maxCalls` | 50 | 200 | un fan-out su una cartella di doc rientra; oltre 200 è meglio un lavoro delegato |
| `deadlineMs` | 10000 | 30000 | letture locali sono ms; 30 s è molto sotto i 270 s della PTC |
| `maxOutputBytes` | 16384 (ricette: 32768) | 65536 | l'output finale è ciò che entra nel contesto: deve restare piccolo; il default 32768 vale solo per le ricette, i piani liberi restano a 16384 |
| dimensione massima per file letto | 262144 byte | 1048576 | evita di caricare binari e log enormi |
| elementi massimi per lista | 1000 | 1000 | tetto fisso, non configurabile |
| passi per piano | 50 | 50 | tetto fisso |
| dimensione del piano | 65536 byte | 65536 | tetto fisso |

Comportamento al superamento:

- `maxCalls`: errore `E_LIMIT_CALLS`, nessun troncamento (un risultato parziale ingannerebbe il modello).
- `deadlineMs`: errore `E_DEADLINE`. Il runner controlla l'orologio tra una chiamata e l'altra; per fermare anche un'espressione bloccata il runner esegue il piano in un `worker_thread` con script fisso (non del modello), terminato dal thread principale alla scadenza. Se questa scelta si rivelasse insufficiente, la fase 02 lo segnala come ostacolo.
- elementi per lista, righe e `grep`: troncamento deterministico (si tengono i primi N dopo l'ordinamento) con `truncated: true` nel risultato del passo.
- file oltre il massimo: `readFile` senza intervallo dà `E_TOOL`; con intervallo legge in streaming solo le righe richieste e imposta `truncated` se il file è comunque oltre il tetto massimo.
- `maxOutputBytes`: con il piano in modalità di default errore `E_OUTPUT_TOO_LARGE`; con `"truncate": true` nel piano (campo facoltativo di primo livello, booleano) l'output viene sostituito da `{ "truncated": true, "bytes": <totale>, "head": <primi byte validi UTF-8> }`. Il default è l'errore, per non perdere dati senza saperlo.

## 6. Sicurezza dei percorsi

Ogni percorso passa, prima di ogni lettura, da questi controlli (stessa logica di `filePath` in `.claude/routing/icm.cjs`, più la denylist):

1. rifiuto di percorsi assoluti, di segmenti `..` e di byte nulli;
2. risoluzione con `realpath` della root e del percorso; se il percorso non esiste si risolve il primo antenato esistente; il risultato deve restare dentro la root (anche per i symlink: un link che punta fuori è `E_PATH_DENIED`);
3. denylist applicata al percorso relativo e al `realpath`: `.git` (qualunque livello), `.env` e `.env.*`, `node_modules`, file `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `credentials*`, `secrets*`, e le chiavi HMAC del routing (la cartella e i file di chiave sotto `.claude/routing/` e il file di stato della sessione, da enumerare in fase 02 leggendo `delivery.cjs` e `policy.cjs`);
4. `glob` e `listDir` omettono le voci in denylist senza segnalarle; l'accesso diretto a una voce in denylist dà `E_PATH_DENIED`.

La verifica avviene a ogni accesso (non una sola volta in validazione) per ridurre la finestra TOCTOU; un file che cambia tra controllo e lettura resta un rischio residuo, accettato perché il piano è in sola lettura e il repo è del progetto.

Mappa dei rischi (ASI) rilevanti:

| Rischio | Trattamento |
|---|---|
| Prompt injection indiretta dai file letti | il runner non interpreta il contenuto dei file; il testo letto è dato nell'output. Il modello deve trattarlo come dato (regola della guida); il rischio resta, perché l'output torna al modello |
| Loop e consumo di risorse | niente cicli nella grammatica, `maxCalls`, `deadlineMs`, `maxOutputBytes` |
| Esecuzione di codice | esclusa per costruzione: il piano è JSON, nessun `eval`, `new Function`, `vm`, `require` dinamico o processo figlio con dati del modello |
| ReDoS in `grep` | mitigato, non eliminato (sezione 4) |
| Fuga di segreti | denylist e `realpath`; il log non contiene contenuti dei file, solo hash |

Nel container non ci sono bwrap, lxc né KVM, e Node 22 non ha `--allow-net`: per questo non si affida l'isolamento a un sandbox del processo ma alla riduzione della superficie (whitelist chiusa).

## 7. Determinismo

Garanzia: stesso piano più stesso stato del repo (commit HEAD e contenuto dei file letti) producono lo stesso output byte per byte.

Regole:

- ogni lista ha un ordine definito (sezioni 3 e 4), ordinamento per code unit, mai per locale;
- serializzazione JSON canonica: chiavi ordinate per code unit a ogni livello, nessuno spazio, `\n` finale unico, numeri nella forma di `JSON.stringify`;
- nessun uso di `Date`, `Math.random`, ambiente, locale, fuso orario o ordine di directory del sistema operativo (le directory si ordinano sempre);
- fine riga normalizzate a `\n`, encoding UTF-8 (byte non validi sostituiti da U+FFFD, in modo uniforme);
- nessun campo `mtime`, `atime`, inode o percorso assoluto negli output.

Resta non deterministico: la generazione del piano da parte del modello (due richieste uguali possono produrre piani diversi) e la durata di esecuzione, che non entra negli hash.

## 8. Log di esecuzione

Un record JSONL per esecuzione, accodato a `<git-dir>/claude-routing-work/ptc-local/runs.jsonl`. La collocazione ricalca `delivery.cjs`, che calcola lo stato con `git rev-parse --absolute-git-dir` e usa la sottocartella `claude-routing-work` (riga 38); resta fuori dall'albero di lavoro e non viene versionata.

Campo | Contenuto
---|---
`v` | 1
`planHash` | SHA-256 del piano in forma canonica
`head` | commit HEAD (oppure `null` se non leggibile, e in tal caso l'hash di output non è garantito riproducibile)
`calls` | lista in ordine: `{step, tool, argsHash, resultHash, bytes}`
`outputHash`, `outputBytes` | hash e byte dell'output stampato
`status` | `ok` oppure il codice di errore
`durationMs` | durata, fuori da tutti gli hash
`session` | id di sessione se noto (facoltativo, vedi sezione 10)

Il log non contiene contenuti di file né output: solo hash e dimensioni. Rieseguire con `--expect <hash>` confronta `outputHash` con il valore atteso e, se differisce, esce con codice 6 e stampa i due hash (vedi sezione 9).

### Telemetria per tentativo (`attempts.jsonl`)

Ogni tentativo di `runPlan` (CLI e MCP `ptc_run`) lascia un evento in `attempts.jsonl`, nella stessa directory di `runs.jsonl`. `runs.jsonl` e `calls.jsonl` restano un record per esecuzione (nessun doppio conteggio per `policy.cjs`): un piano non valido scrive solo `attempts.jsonl`. Il ramo validate-only (`ptc_validate`, `--validate`) non scrive nulla.

Campo | Contenuto
---|---
`v`, `at` | 1; timestamp in ms
`attempt` | 16 caratteri esadecimali casuali
`source` | `cli` oppure `mcp`
`mode`, `recipeId`, `revision` | `run`, `plan`, 3
`planHash` | SHA-256 del piano canonico, `null` se non valido
`calls`, `inputBytes`, `outputBytes` | chiamate interne, byte del piano, byte dello stdout
`complete`, `causes` | copertura dei dati (sezione completezza); `null` e `{}` se non c'e un risultato
`status`, `durationMs` | `ok` o codice di errore; durata

L'evento non contiene mai testo del piano, argomenti, pattern, contenuti, match, messaggi di errore o percorsi. Interruttore: `CARONTE_PTC_TELEMETRY=off` (anche `0` o `false`, maiuscole indifferenti) non crea alcun file e non cambia output, exit code e `outputHash`. Rotazione: se `attempts.jsonl` supera 1 MiB prima dell'append diventa `attempts.1.jsonl` (una sola copia, sovrascritta). Ogni errore di scrittura e' ignorato.

## 9. Errori

L'errore è un oggetto JSON su stdout (non su stderr, per essere letto dal modello): `{ "error": { "code", "message", "step" } }`, con `step` uguale all'id del passo o `null`. Il messaggio non include contenuti di file.

| Codice | Quando | Exit code |
|---|---|---|
| `E_SCHEMA` | JSON non valido, campo ignoto, valore fuori regola | 2 |
| `E_REF` | riferimento a id sconosciuto o successivo | 2 |
| `E_PATH_DENIED` | percorso fuori root, symlink uscente, denylist | 3 |
| `E_LIMIT_CALLS` | superato `maxCalls` | 4 |
| `E_DEADLINE` | superato `deadlineMs` | 4 |
| `E_OUTPUT_TOO_LARGE` | output oltre `maxOutputBytes` senza `truncate` | 4 |
| `E_TOOL` | errore di un tool o di un'operazione (file assente, tipo errato) | 5 |
| `E_EXPECT` | hash atteso diverso (solo con `--expect`) | 6 |
| `E_INCOMPLETE` | un'aggregazione (`group`, `sort`, `count`, `unique`) riceve dati incompleti | 7 |
| errore interno | bug del runner | 1 |

### Completezza dei dati e `E_INCOMPLETE`

Ogni valore intermedio porta con se una copertura `{complete, causes}`, tenuta separata dai dati. Le cause (con il conteggio degli elementi o dei file coinvolti) sono: `list_cap` (eccedenza oltre 1000 elementi), `max_per_file` (match oltre `maxPerFile`), `file_too_large` (file oltre 262144 byte saltato da `grep`), `binary` (file con byte NUL saltato), `text_truncated` (riga oltre 500 caratteri abbreviata, o file oltre 1048576 byte letto in parte), `max_walk` (visita oltre 20000 voci). La copertura si propaga lungo `from`, `each` e `concat`.

`group`, `sort`, `count` e `unique` su dati incompleti non producono un risultato: errore `E_INCOMPLETE`, exit code 7, messaggio `<op>: dati incompleti (causa=n,...)` con solo tipo e numero delle cause, mai contenuti, testo trovato o percorsi assoluti. Una classifica `grep -> group -> sort -> take` e quindi esatta oppure errore. I piani con dati completi hanno output ed exit code invariati.

Campo facoltativo di primo livello `"preview": true` (booleano): se l'output finale e incompleto lo si restituisce marcato `{ "preview": true, "incomplete": true, "causes": {...}, "data": <valore> }` con exit 0; con dati completi l'output e invariato. Senza il campo il comportamento e quello standard.

Comportamento residuo: i passi che non aggregano (tool, `concat`, `flatten`, `lines`, `take`, `filter`, `pick`) continuano a restituire la lista troncata con `truncated: true` e senza errore (compatibilita con i piani v1); l'incompletezza e registrata e blocca ogni aggregazione successiva, ma senza `preview` un output finale non aggregato non e marcato nello stdout, che resta identico a v1. In tal caso il runner scrive su STDERR una sola riga `AVVISO: output incompleto (causa=n,...)` (solo tipi di causa e conteggi, mai contenuti o percorsi); l'exit code resta 0. Con dati completi lo stderr e vuoto. La marcatura dentro il JSON per il server MCP e demandata alla fase 04 (output `{data,meta}`).

Exit code 0 solo a successo. Dopo il primo errore il runner si ferma: nessun risultato parziale.

## 10. Budget e telemetria

Problema: gli hook non vedono le chiamate interne (doc PTC, sezione 4). `.claude/hooks/coordinator-budget.cjs` conta solo `Read` e `Grep` del thread principale e li confronta con `maxReads` in `policy.json`. Il contatore sta in `state.reads`, nel file di sessione `<git-dir>/caronte-routing/session-<hash>.json` (`policy.cjs`, righe 124-141 e 343-348), azzerato a ogni `Agent`/`Task` completato (riga 372) e a ogni nuovo turno (riga 380). `record-telemetry.cjs` registra solo gli eventi degli strumenti tramite `toolEvent`, con la cartella `<git-dir>/caronte-telemetry` (`telemetry.cjs`, riga 23).

Risultato della lettura: oggi NON esiste un punto di aggancio per dichiarare le chiamate interne di un comando Bash. Il runner non conosce `session_id` (non è nell'ambiente di Bash) e nessun hook legge un file di conteggio esterno. Non si inventa un'API; si definisce come requisito per la fase 02.

Interfaccia proposta (requisito della fase 02):

1. Il runner scrive, a fine esecuzione, anche un record di conteggio in `<git-dir>/claude-routing-work/ptc-local/calls.jsonl`: `{ "at": <epoch ms>, "calls": <n>, "planHash": "..." }`. Il tempo è un dato di log e non entra negli hash.
2. `coordinatorPre` in `policy.cjs` (non il file del hook) legge, a ogni `Read`, `Grep` e `Bash` del thread principale, le righe complete aggiunte a `calls.jsonl` dopo la posizione `ptcSeenOffset` (byte già letti) del file di sessione, addebita 1 lettura a `state.reads` per riga valida e avanza `ptcSeenOffset`. La posizione evita doppi conteggi anche con lo stesso istante `at` (il tempo non decide); una riga senza a capo finale aspetta di essere completa; senza posizione si parte dalla fine del file; un log più corto della posizione è stato rifatto e si rilegge da capo. Se il file manca o è illeggibile, fail open (come gli altri errori interni del hook).
3. Il costo sul budget è 1 lettura per invocazione del runner, qualunque sia `calls`, comprese le invocazioni che falliscono dopo la validazione. `calls` resta nel log come telemetria. La scelta riconosce che l'invocazione è una sola chiamata del coordinatore; l'implementazione è della fase 02.
4. In fase 02: aggiungere i campi a `readState` (`ptcSeenOffset`), estendere il matcher del hook a `Bash` (oggi non è tra i comandi contati) e aggiungere un test che dimostri che un piano con 30 chiamate supera `maxReads`.
5. Telemetria: il runner non scrive nella cartella `caronte-telemetry`; il consolidamento in `summarize` è facoltativo e rinviato.

## 11. Uso e routing

CLI proposta, una sola riga di comando:

```
node tools/ptc-local/ptc-local.cjs <piano.json|->            esegue il piano (- legge da stdin)
node tools/ptc-local/ptc-local.cjs --validate <piano.json|->  solo validazione, nessuna chiamata
node tools/ptc-local/ptc-local.cjs --expect <hash> <piano.json|->  esegue e confronta outputHash
```

Chi lo invoca (v1): solo il coordinatore, tramite Bash, dopo GateGuard e passando da RTK; i worker non lo invocano. I profili in sola lettura (ricerca-haiku, Explore, decisione-opus, i reviewer) non hanno Bash e restano fuori; un tool MCP per loro è rinviato (sezione 14). Stato attuale: l'MCP è usato dai profili di sola lettura senza Bash (ricerca-haiku, Explore, decisione-opus, reviewer ECC), solo con le ricette `icm_summary`, `file_stats` e `multi_grep`; il resto dà `E_SCOPE`. Il coordinatore non lo usa.

Quando usarlo: quando un singolo Read o Grep non basta e serve un'aggregazione locale ripetibile coperta dal runner (titoli di molti doc, conteggi per file, intestazioni da più file) dove i valori intermedi non servono al modello; nessuna soglia numerica, perché il benchmark A/B non ha mostrato risparmio di token. `ptc_run` valida il piano internamente: `ptc_validate` non va chiamato prima. Quando no: lookup singolo (una `Read` o un `Grep` mirati bastano e sono più semplici), compiti in cui il modello deve vedere il contenuto, e qualsiasi scrittura.

## 12. Esempi

Esempio (a): elenco dei doc in `docs/` con titolo (prima riga), ordinati.

```json
{
  "version": 1,
  "steps": [
    { "id": "files", "tool": "glob", "args": { "pattern": "docs/*.md" } },
    { "id": "heads", "tool": "readFile", "each": "files", "as": "f",
      "args": { "path": { "ref": "f" }, "startLine": 1, "endLine": 1 } },
    { "id": "titles", "op": "pick", "from": "heads", "fields": ["path", "text"] },
    { "id": "sorted", "op": "sort", "from": "titles", "by": [{ "field": "path" }] }
  ],
  "output": "sorted"
}
```

Output atteso (forma; il contenuto dipende dai file presenti):

```json
[{"path":"docs/Caronte_PTC_Locale_Contratto.md","text":"# Contratto della PTC locale di Caronte"},{"path":"docs/Caronte_Piano_Integrazione_PTC.md","text":"# Piano di integrazione del programmatic tool calling in Caronte"}]
```

Esempio (b): conteggio delle occorrenze di un termine per file, primi 10.

```json
{
  "version": 1,
  "steps": [
    { "id": "hits", "tool": "grep", "args": { "pattern": "maxReads", "glob": ".claude/**/*.cjs" } },
    { "id": "perFile", "op": "group", "from": "hits", "by": "path", "aggregates": { "n": { "fn": "count" } } },
    { "id": "ranked", "op": "sort", "from": "perFile", "by": [{ "field": "n", "order": "desc" }, { "field": "key" }] },
    { "id": "top", "op": "take", "from": "ranked", "n": 10 }
  ],
  "output": "top"
}
```

Output atteso (forma): `[{"key":".claude/routing/policy.cjs","n":5}, ...]` con al massimo 10 elementi. Il numero esatto dipende dal repo.

Esempio (c): stato delle fasi di un run ICM (`icmStatus` è incluso).

```json
{
  "version": 1,
  "steps": [
    { "id": "st", "tool": "icmStatus", "args": { "run": ".icm/ptc-locale/run.json" } },
    { "id": "stages", "op": "pick", "from": "st", "fields": ["next", "stages"] }
  ],
  "output": "stages"
}
```

Output atteso (forma): `{"next":"01_contratto","stages":[{"id":"01_contratto","ok":false,"reason":"mai verificata"}, ...]}`.

In (c) `pick` su un oggetto restituisce un oggetto; il passo `st` è la proiezione ridotta di `status` (sezione 4).

Esempio (d): stato di 2 run con `values` + `each` + `icmStatus` (2 chiamate, il passo `runs` costa 0).

```json
{
  "version": 1,
  "steps": [
    { "id": "runs", "values": [".icm/ptc-locale/run.json", ".icm/ptc-locale-v2/run.json"] },
    { "id": "st", "tool": "icmStatus", "each": "runs", "as": "r", "args": { "run": { "ref": "r" } } }
  ],
  "output": "st"
}
```

Esempio (e): `concat` di liste e scalari (l'ordine dato, nessuna deduplicazione).

```json
{
  "version": 1,
  "steps": [
    { "id": "a", "values": [1, 2] },
    { "id": "b", "values": [{ "items": [3] }] },
    { "id": "tutto", "op": "concat", "from": ["a", "b.0.items"] }
  ],
  "output": "tutto"
}
```

Output atteso: `[1,2,3]`.

## 13. Misura (fase 03)

Indicatore deterministico: byte che entrano nel contesto del modello. Per ogni compito si confrontano (A) l'output del runner con un solo piano e (B) la somma dei byte degli output delle letture dirette equivalenti (`Read`, `Grep`, `Glob` o loro equivalenti Bash), contati come testo restituito al modello, più il testo dei comandi. Non sono token fatturati e non si afferma nulla sul costo.

Compiti di riferimento proposti (da confermare dall'utente):

1. i titoli (prima riga) di tutti i doc in `docs/` ordinati (esempio a);
2. i 10 file con più occorrenze di `maxReads` o di un altro termine (esempio b);
3. lo stato delle fasi di due run ICM (esempio c, con `icmStatus`).

Soglia fissata prima: il runner deve ridurre i byte nel contesto di almeno il 20% rispetto alle letture dirette su ciascun compito (valore proposto, DA CONFERMARE dall'utente prima di misurare). Il piano stesso (il JSON scritto dal modello) è contato nel lato A.

Criterio di arresto: se la mediana dei tre compiti non raggiunge la soglia, o se anche un solo compito supera i byte delle letture dirette, la fase 04 non parte e si documenta l'esito. Alla misura si aggiunge un controllo di determinismo: stesso piano due volte, stesso `outputHash`.

### 13.1 Ricetta `grep_rank` (PTC v3, fase 04)

Il campo `plan` di `ptc_run` e `ptc_validate` e una stringa JSON con due involucri esclusivi: la ricetta piatta `{"recipe":"grep_rank","pattern":"...","glob":"...","limit":10}` oppure il piano v1 `{version:1,steps,output}`. I due involucri valgono per `runPlan` e il CLI; via MCP sono ammesse solo le ricette `icm_summary`, `file_stats` e `multi_grep`, altrimenti `E_SCOPE` (controllo prima dell'esecuzione; un testo che non è JSON resta `E_SCHEMA`).

- Validazione (`E_SCHEMA`, exit 2, prima di qualsiasi I/O): ricetta ignota, chiavi extra, `recipe` insieme a `steps`, `pattern` o `glob` mancanti, vuoti o oltre 200 caratteri, `limit` non intero tra 1 e 100 (0, 101, "10", 1.5, null). `limit` predefinito 10.
- Esecuzione: la ricetta e compilata nel piano v1 equivalente (riferimento: grep, group by path, sort per conteggio decrescente e percorso crescente, take limit) ed eseguita con un percorso ottimizzato che conta le righe corrispondenti per file durante la scansione. Una riga conta 1 anche con il termine ripetuto; il top-K e calcolato sull'insieme completo.
- Output: `{"data":[[percorso,conteggio],...],"meta":{"unit":"matchingLines","complete":true,"filesScanned":N,"excluded":M,"truncated":false}}`, JSON canonico con newline finale. `list_cap` non si applica.
- Completezza: le cause `file_too_large`, `binary` e `max_walk` danno `E_INCOMPLETE` (exit 7) con il messaggio `grep_rank: dati incompleti (causa=n,...)`; `text_truncated` e ignorata perche il conteggio non dipende dal testo oltre il limite di riga.
- Differenza voluta rispetto al piano v1: oltre 1000 corrispondenze il piano v1 da `E_INCOMPLETE`, la ricetta restituisce il conteggio esatto.
- Telemetria: `recipeId: "grep_rank"` e `revision: 1` per le ricette; `recipeId: "plan"` e revisione 3 per i piani v1.
- Schema MCP: le descrizioni di `ptc_run` e `ptc_validate` sono ridotte (le due forme, un esempio, rimando a `ptc_validate`); i byte di `tools/list` scendono sotto i 1448 precedenti. Dal run `ptc-solo-conveniente` `tools/list` pesa 1398 byte.

### 13.2 Ricette di testo (PTC v3, fase 05)

Sei ricette nel registro (revisione 1). Richiesta piatta `{recipe, ...argomenti}`; chiavi extra, `steps`, tipi errati o valori fuori limite danno E_SCHEMA prima di qualsiasi I/O. Uscita canonica `{data, meta}`; `meta` = `{unit, complete:true, filesScanned, excluded, truncated:false, ...}`. Cause che rendono l'esito non esatto (E_INCOMPLETE, exit 7): `file_too_large`, `binary`, `max_walk`, `list_cap`, `work_cap`, `section_cap`. Il piano espanso e minimo (glob/readFile/grep) dove non esiste equivalente v1.

| Ricetta | Argomenti | Dati | Unita |
| :-- | :-- | :-- | :-- |
| `file_stats` | `glob` | `[[path,{bytes,lines,chars}]]` ordinato per path | `bytes` (`meta.units`: bytes, lines, codePoints) |
| `grep_count` | `pattern`, `glob`, `unit` lines\|occurrences (default lines), `limit` 1-100 opz. | `[[path,n]]`, file a 0 omessi; `meta.total` | `matchingLines` / `occurrences` |
| `multi_grep` | `patterns` 1-10 distinti, `glob`, `output` counts\|text (default counts) | counts: `[[path,[n per pattern]]]`; text: `[[path,[[n,testo]]]]` (n da 1, testo max 300 caratteri), file senza corrispondenze omessi | `matchingLinesPerPattern` (counts); `matchingLines` con `cutLines` = righe tagliate (text) |
| `file_headers` | `glob`, `lines` 1-20 (default 1), `match` regex opz. | `[[path,[righe]]]` (BOM e CRLF normalizzati, file vuoto `[]`); con `match` restano solo le righe corrispondenti tra le prime `lines`, `[]` se nessuna | `lines` |
| `file_sections` | `path` (usato come glob, solo il primo file), `start`, `end` opz., `mode` first\|all (default all) | `{found, sections:[[line,[righe]]]}` | `lines` |
| `log_summary` | `path`, `format` = `iso8601` | `{entries, invalidTimestamp, continuationLines, orphanLines, first, last, byLevel}` | `entries` |

`file_headers` con `match`: il filtro agisce sulle prime `lines` righe (non oltre); `match` deve essere una stringa non vuota (altrimenti E_SCHEMA), una regex non valida da lo stesso esito di `multi_grep`; senza `match` l'uscita e i `args` del piano restano identici (stessa chiave di cache).

Regole: `grep_count` con `limit` tiene i primi N per path (`truncated:true` se tagliati). `file_sections`: `line` e il numero (base 1) della prima riga dopo il delimitatore; la sezione termina prima del successivo `start`, al PRIMO `end` (la riga `end` non e inclusa) o a EOF; oltre 50 sezioni `section_cap`. `multi_grep` accetta output=counts|text (default counts). `multi_grep` oltre 5.000.000 di righe*pattern: `work_cap`. `log_summary`: una riga senza prefisso ISO e continuazione (o orfana se precede la prima voce); date inesistenti contano in `invalidTimestamp` ed escono da `first`/`last`.

### 13.3 Ricette strutturate (PTC v3, fase 06)

Sette ricette in `tools/ptc-local/structured-recipes.cjs`, tutte con revisione 1, output canonico `{data, meta}`, completezza propagata (E_INCOMPLETE, exit 7, con causa quando un limite e' superato) ed E_SCHEMA (exit 2) prima di qualsiasi I/O. Il catalogo conta 14 ricette.

| Ricetta | Argomenti | data |
| :-- | :-- | :-- |
| json_extract | glob, pointer RFC 6901 | per file found con valore, missing o invalid_json |
| config_compare | left, right, pointer opzionale | differenze `[pointer, added/removed/changed, ...]` ordinate |
| icm_summary | run | stato complete, incomplete, missing o invalid, prossima fase, fasi |
| duplicate_detection | glob, minBytes (default 1) | gruppi `[sha256, byte, [path]]` confermati byte per byte |
| project_inventory | glob (default `**`) | `[estensione, file, byte]` |
| symbol_refs | glob, symbol (identificatore, max 200) | `[path, textual, semantic]` con almeno un conteggio > 0 |
| dependency_scan | glob | `{edges, external, unresolved, cycles}` |

symbol_refs: `textual` conta le occorrenze a confine di identificatore in tutto il testo; `semantic` conta i token identificatore nel codice, inclusi gli accessi a proprieta' ed esclusi commenti, stringhe e regex. dependency_scan estrae `import ... from`, `import 'x'`, `export ... from`, `require('x')`, `import('x')`; un argomento non letterale o un relativo non risolto finisce in `unresolved [path, riga, kind]`; i relativi si risolvono sui file del glob con suffissi `''`, `.js`, `.cjs`, `.mjs`, `/index.js`; i cicli sono le componenti fortemente connesse (Tarjan) con almeno 2 file o un self-loop, membri ordinati.

Analisi: `tools/ptc-local/js-deps.cjs`, tokenizzatore lineare a tabella di stati, senza eval, Function o require dei file analizzati. Copre `.js`, `.cjs`, `.mjs` (meta.languages `javascript`, `commonjs`, `esm`); le altre estensioni sono contate in `meta.unsupported` e non analizzate. Limiti noti: la distinzione regex/divisione e' euristica (dopo `}` si assume una regex); nessuna lettura di package.json `exports` ne' di alias.

### 13.4 Indice delle ricette e resolver (PTC v3, fase 07)

L'indice `tools/ptc-local/recipe-index.cjs` e' generato dal registro `RECIPES` ed e' separato dagli indici FSR (lo schema FSR non ha il tipo `ptc_recipe`; l'esportazione verso FSR e' rinviata). Nessun processo figlio, nessuna chiamata a modelli.

- Scheda: `{id, revision, lang: it|en, intents, keywords, negatives, required}`; 14 ricette per 2 lingue danno 28 schede ordinate per `id+lang`. `required` e' un sottoinsieme di `args`. Le frasi sono minuscole e senza accenti.
- `indexVersion` e' lo sha256 del JSON canonico delle schede: cambia con una keyword o una revisione.
- Ordine di decisione: `allowed` filtra PRIMA del ranking (una ricetta non ammessa non sposta l'ambiguita'; `allowed` vuoto da' sempre nativo); poi negazione, lettura diretta, punteggio (intent +3, keyword +2, negativi -3), unita'.
- Costanti esportate: `THRESHOLD` 3, `MARGIN` 2, `DEFAULT_TIMEOUT_MS`, `MIN_TOP1_PRECISION` 4/5.
- Esito: `{choice, recipeId?, revision?, args?, tool?, reason, source, bytes}`; `bytes` e' la lunghezza UTF-8 della scheda breve con esempio, 0 per il nativo. Le ricette restano `access: read`: `write_split` lascia la modifica a un Edit nativo (`followUp: 'Edit'`).

| Motivo | Significato |
| :-- | :-- |
| match | Ricetta scelta con soglia e margine rispettati |
| no_match | Nessuna ricetta; lettura diretta nativa |
| ambiguous | Scarto fra primo e secondo sotto `MARGIN` |
| negated | Negazione davanti a un verbo di ricetta |
| unit_mismatch | Occorrenze richieste ma ricetta o unita' non disponibile |
| not_allowed | Ricetta trovata ma non ammessa, o `allowed` vuoto |
| fsr_missing, fsr_timeout, fsr_stale_index, fsr_obsolete_id | Casi T23 dell'adattatore FSR iniettato |
| write_split | Lettura via ricetta, modifica nativa |

T23: FSR e' interpellato al piu' una volta e solo se il locale non trova ricette; la risposta `{id, revision, indexVersion}` e' validata contro registro e versione correnti. Metriche (`evaluate`): precisione top1 e recall come frazioni intere, falsi positivi, byte iniettati e massimi. Sul test set: falsi positivi 0 e precisione >= `MIN_TOP1_PRECISION`.

### 13.5 Router in osservazione (PTC v3, fase 08)

`tools/ptc-local/router.cjs` espone funzioni pure (`route`, `cost`, `observe`, `summarize`): nessun I/O, nessun ambiente, nessun processo figlio. Nessuna promozione automatica, nessuna doppia esecuzione: il router suggerisce soltanto e non cambia la strategia eseguita ne' output, exit code o `outputHash`.

Regole in ordine (una per helper): (1) profilo escluso o isolamento `strict` -> `unavailable`; (2) richiesta esplicita autorizzata -> quel livello, L2 solo per questa via, non autorizzata -> L0 `explicit_denied`; (3) tool singolo -> L0; (4) ricetta assente, copertura incerta o stima mancante -> L0; (5) tariffa sconosciuta -> L0, costi `null`; (6) L1 se `costL1 * 10000 < (10000 - marginBp) * costL0` (confronto stretto fra interi); (7) altrimenti L0.

| Motivo | Livello | Significato |
| :-- | :-- | :-- |
| excluded | unavailable | Profilo escluso o isolamento strict |
| explicit | L0, L1 o L2 | Richiesta esplicita rispettata |
| explicit_denied | L0 | L1 o L2 richiesto senza autorizzazione |
| single_tool | L0 | Un solo tool |
| no_recipe | L0 | Nessuna ricetta |
| uncertain | L0 | Copertura incerta |
| no_estimate | L0 | Stima assente (default: nessun `estimator`) |
| unknown_rate | L0 | Tariffa mancante o non intera >= 0 |
| cheaper | L1 | Costo L1 sotto la soglia |
| not_cheaper | L0 | Costo L1 uguale o sopra la soglia |

Margini in punti base di risparmio: `MARGINS_BP` = [0, 1000, 2500, 4000]; default `DEFAULT_MARGIN_BP` 2500, cioe' fattore 0,75. Altri valori lanciano `RangeError`.

Costo: `cost(tokens, rates, retry)` in micro-unita' per milione di token, con `base` = somma di token x tariffa su input, output, cacheRead, cacheWrite; con retry `{retryBp, retryCostBp}` (se non gia' incluso nella stima) `expected = base + floor(base * retryBp * retryCostBp / 1e8)`. Se una tariffa non e' un intero >= 0 il risultato e' `null`, `monetary` e' false e non c'e' promozione.

Campo `route` di `attempts.jsonl`: `{suggested, actual: 'L1', reason, marginBp, costL0, costL1, monetary, agree}`, con `agree = (suggested === 'L1')`; su errore del router `{error: 'router_failed'}`. Configurazione solo iniettata (`opts.routerConfig`, `opts.router` nei test): nessuna nuova chiave di ambiente; con `CARONTE_PTC_TELEMETRY=off` il router non viene chiamato. Senza tariffe ne' `estimator` il router suggerisce solo L0. `summarize` aggrega per famiglia (`recipeId` o `plan`).

Il margine del router e' una soglia di costo per singola richiesta; non coincide con le soglie di rilascio del benchmark (sezione 13), che giudicano l'insieme delle misure.

### 13.6 Handle di sessione (PTC v3, fase 09)

Modulo `tools/ptc-local/handles.cjs`: store in memoria del processo MCP con al piu 8 handle, 8 MiB (8388608 byte) in totale e TTL di 5 minuti (300000 ms, scaduto da `t >= ttl`). Sfratto LRU (il meno recente per primo) quando serve spazio; un risultato oltre 8 MiB da `E_LIMIT` (`handle_too_large`). Nessuna nuova tool MCP: `TOOLS` resta `ptc_run` e `ptc_validate`.

Legame: ogni handle e legato a `{project, worktree, session, perms, revision}`; get e release confrontano tutti i campi. Ogni caso non valido (inesistente, scaduto, sessione o legame diversi) restituisce lo stesso errore `E_HANDLE` con l'unico messaggio `handle inesistente o non piu valido`.

Invalidazione: alla creazione si registra lo sha256 di ogni file letto; a ogni get si ricalcola. Se un file e cambiato o sparito lo handle e eliminato e il primo get risponde `E_HANDLE_STALE` (`handle non piu valido: un file letto e cambiato`); i successivi `E_HANDLE`.

Operazioni, passate nel parametro `plan` di `ptc_run` come testo JSON `{"handle":id,"op":"get"|"slice"|"release","offset"?,"limit"?}`: `get` restituisce il testo salvato; `slice` opera solo sull'array `data` e restituisce `{data,offset,limit,total}` con `offset` intero >= 0 e `limit` intero 1-1000; `release` elimina lo handle. Le operazioni non producono telemetria.

Salvataggio: via MCP `store:true` vale solo sulle ricette ammesse (`icm_summary`, `file_stats`, `multi_grep`). `store:true` e ammesso solo nelle ricette, solo nell'involucro (escluso da args e dal piano espanso, quindi `planHash` e `outputHash` non cambiano) e solo con risultato completo; l'uscita diventa `{handle,bytes,outputHash,ttlMs}`. Risultato incompleto: `E_INCOMPLETE` (`store rifiutato: risultato incompleto`); un errore resta l'errore originale. Dalla CLI, o senza sessione, `store:true` e rifiutato con `E_SCHEMA` (`store:true richiede una sessione persistente (server MCP con handle attivi)`) prima di ogni lettura. `store:false` o altri valori: `store non valido: solo true`.

Interruttore: la variabile `CARONTE_PTC_HANDLES` (`on`, `1`, `true`; spenta per default) e letta solo nel ramo di avvio di `ptc-mcp-server.cjs`; e l'unica eccezione documentata al divieto di nuove variabili di ambiente. Con l'interruttore spento `store:true` da l'errore sopra e ogni handle da `E_HANDLE`. Lo store e svuotato alla chiusura dell'input.

L'ID dello handle e casuale ed e escluso dal confronto deterministico. Limite noto: le impronte sono calcolate dopo l'esecuzione e l'insieme dei file di un glob non e ricalcolato per gli handle (risolto in fase 10 per la cache, vedi 13.7; gli handle restano su impronte).

### 13.7 Cache dei risultati (PTC v3, fase 10)

Cache in memoria per sessione, attiva solo nel server MCP con `CARONTE_PTC_CACHE` uguale a `on`, `1` o `true` (letta solo nel ramo main). La CLI non la usa. Nessuna persistenza su disco.

Chiave: sha256 di formato, progetto, worktree, permessi, revisione del runner, id e revisione della ricetta, hash del piano. I file non stanno nella chiave: ogni voce conserva le impronte forti (sha256 di percorso reale e contenuto) dei file letti e le enumerazioni glob registrate.

Validazione a ogni lettura: si ricalcolano impronte ed enumerazioni; qualsiasi differenza o errore scarta la voce (miss, contatore stale). Cambi a parita di lunghezza e mtime, creazioni, rimozioni, rinomine e retarget di link invalidano.

Limiti: 32 voci, 8388608 byte, TTL 300000 ms di inattivita, espulsione LRU. `stats()` espone count, bytes, keys, hits, misses, stale, verifyMs, scanMs.

Cacheabili solo risultati completi e riusciti di ricette, non volatili (list_dir, stat, troncamenti), senza `store:true`. In dubbio si ricalcola. Un hit percorre lo stesso percorso di un miss (`--expect`, log, tentativi) e produce stdout identico byte per byte. Un errore nella memorizzazione lascia la cache invariata. Limiti noti: TOCTOU fra verifica ed esecuzione; nessuna deduplica delle richieste concorrenti in volo.

### 13.8 Apprendimento controllato (PTC v3, fase 11)

Ogni esecuzione di un piano registra in `signatures.jsonl` (stesso logDir, stessa rotazione a 1 MiB in `signatures.1.jsonl`, disattivato da `CARONTE_PTC_TELEMETRY=off`) un record `{v:1, attempt, session, signatureHash, signature}`. La firma e strutturale e priva di letterali: `{v:1, recipe, steps:[{op, args:{nome:tipo}, deps:[indici relativi]}]}`, con tipi `str|num|bool|null|arr|obj|ref` e chiavi ordinate; l'hash e lo sha256 della firma serializzata. `attempts.jsonl` mantiene le 16 chiavi invariate: il legame e per `attempt`, risolto in lettura da `learnCandidates(opts)` (righe malformate ignorate).

Sessione: id casuale per processo per la sorgente `mcp`; per la CLI `opts.session`, altrimenti null (conta come esecuzione, non come sessione). Si contano solo esecuzioni con `status` ok, `complete` true e firma; un ritentativo (stessa firma e sessione dopo un record non contabile) e escluso. Soglie: 20 esecuzioni in almeno 3 sessioni distinte.

`candidates` restituisce `{signatureHash, signature, runs, sessions, firstAt, lastAt}` ordinati per esecuzioni decrescenti e hash. `buildTemplate` accetta solo op in `allowedOps` (altrimenti `op_not_allowed`); `review` valuta i casi noti e, se uno fallisce, restituisce registro e indice invariati; se passa, una proposta `{revision, previous, template}`; `rollback` restituisce `previous`. Nessuna promozione automatica, nessun codice generato eseguito, `recipes.cjs` e `recipe-index.cjs` non vengono mai modificati. Nessun nuovo tool MCP, flag CLI o variabile d'ambiente.

### 13.9 Distribuzione (PTC v3, fase 14)

Installazione e aggiornamento distribuiscono i moduli di `tools/ptc-local/` ma non i dati generati: le cartelle `fixtures/` e `reports/` (anche annidate), i file `.jsonl` e `.log` e i file `.report.`. Le copie dei moduli PTC v3 precedenti (commit c6d3983) sono riconosciute da `previous-files.json` (gruppo `ptcV3Hashes`) e aggiornate senza conflitto; un file personalizzato resta un conflitto. Interruttori in vigore: `CARONTE_PTC_MCP=off` (nessuna registrazione del server `ptc`, rimozione delle voci Caronte), `CARONTE_PTC_TELEMETRY`, `CARONTE_PTC_HANDLES`, `CARONTE_PTC_CACHE`. Ricette ed esempio eseguibile: `docs/Caronte_PTC_Ricette.md`.

## 14. Fuori scopo

| Voce | Condizione per riprenderla |
|---|---|
| JS o Python libero scritto dal modello | isolamento reale (microVM, gVisor o mxc su Windows) disponibile e verificato; nel container mancano bwrap, lxc e KVM |
| Scrittura di file | decisione dell'utente e un piano con perimetro modificabile; oggi ogni scrittura passa dalla delega ICM |
| Rete | un isolamento di rete verificabile (Node 22 non ha `--allow-net`) e un caso d'uso concreto |
| Git (log, diff, blame) | tool dedicato senza shell, con argomenti chiusi e perimetro definito |
| Tool MCP e profili senza Bash | un server MCP locale in sola lettura che riusi il runner, con allowlist in `.claude/settings`; rinviato dall'utente (poi realizzato, limitato alle tre ricette: vedi sezione 11) |
| `fsrSearch` | un'API di ricerca in-process nell'indice FSR, senza processi figli (oggi `fsr-index.cjs` avvia Python) |
| Riproduzione della Messages API e del container | non pertinente: l'utente ha escluso API e costi |
| Esecuzione parallela reale | misura che dimostri un beneficio e determinismo mantenuto |

## 15. Fasi successive

| Fase | Contenuto | File previsti |
|---|---|---|
| 02 runner e interprete | TDD con ub-mode (CRAP<10, dryer >=0,8, mutator sui file del piano); validatore, interprete, tool, log, errori, aggancio al budget (sezione 10) | `tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/lib/*.cjs`, `tools/ptc-local/test/*.test.cjs`, modifica di `.claude/routing/policy.cjs` e del matcher in `.claude/settings` con relativo test |
| 03 misura | tre compiti di riferimento, indicatore in byte, soglia confermata dall'utente, controllo di determinismo | `docs/Caronte_PTC_Locale_Misura.md`, piani in `.icm/ptc-locale/03_misura/` |
| 04 skill opt-in e distribuzione | solo se la misura è favorevole: skill che spiega quando usare il runner e il formato del piano, distribuzione con il kit | `.claude/skills/ptc-locale/SKILL.md`, voci nel manifest di distribuzione, aggiornamento della guida |

Ogni fase ha un run ICM con la propria verifica; la fase 04 non parte senza l'esito della 03.
