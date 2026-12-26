# Decisione: comando locale di ricerca delle funzioni da riusare (passo 1, JavaScript)

Testo di decisione-opus, riportato dal coordinatore. Le note «Verificato dal coordinatore» sono aggiunte dopo un controllo sul codice.

## Scelta in breve

`tools/ptc-local/reuse-search.cjs`, con un estrattore nuovo `tools/ptc-local/js-symbols.cjs` sopra js-deps.cjs. Punteggio lessicale in memoria pesato per rarità (idf) e un glossario tecnico italiano-inglese esplicito. Nessuna dipendenza, nessun modello, nessuno stato.

- Compromesso: il richiamo è limitato al vocabolario. Sinonimi fuori dal glossario, su funzioni senza commento e con nomi abbreviati, non trovano nulla. In cambio la risposta è deterministica, gratuita e spiegabile (campo `why`).
- La invaliderebbe la misura del punto 6 sotto soglia (meno di 3 su 4 tra le richieste tenute da parte, oppure meno di 10 su 12): si torna a una decisione senza ritoccare il glossario sulle parole di quelle richieste.

Verificato dal coordinatore: i token di js-deps hanno `line`; i commenti non producono token; `${` e la `}` che lo chiude non producono token di punteggiatura; `=>` arriva come due token `=` e `>`. Il commento sopra una dichiarazione si ricava dalle righe di testo.

## 1. File

Nuovi:
- `tools/ptc-local/js-symbols.cjs`: dichiarazioni con riga, fine, firma, commento, export. In tools/ptc-local viene distribuito senza toccare install.cjs.
- `tools/ptc-local/reuse-search.cjs`: elenco file, indice, punteggio, formato, CLI (`require.main === module`).
- `tests/js-symbols.test.cjs`, `tests/reuse-search.test.cjs`, `tests/reuse-search-relevance.test.cjs`.

Modificati: `.claude/skills/procedure/references/feature.md` (solo la riga Input di P1), `CHANGELOG.md`, `previous-files.json`.

Non toccati: delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs, install.cjs, ptc-local.cjs, js-deps.cjs, CLAUDE.md, refactoring.md, bug-fix.md.

## 2. CLI

```
node tools/ptc-local/reuse-search.cjs [--json] [--root DIR] [--limit N] [--] <obiettivo...>
node tools/ptc-local/reuse-search.cjs --help
```

Obiettivo: argomenti posizionali uniti da uno spazio, massimo 300 caratteri. `--root` predefinito `process.cwd()`. `--limit` da 1 a 5, predefinito 5. `--` chiude le opzioni.

Uscita testuale, massimo 2048 byte UTF-8. Oltre il limite si tolgono le righe di commento dall'ultimo risultato verso il primo, poi i risultati in coda.

```
Riuso: 3 funzioni per «leggi un file JSON» (169 file letti, 2 saltati)
1. readJson(file) .claude/routing/attempts.cjs:41 locale; usata in 1 file; test: nomina tests/attempts.test.cjs
   «<commento sopra, max 120 caratteri>» [anche in 6 altri file]
2. ...
Suggerimento, non vincolo: leggi il codice prima di riusarlo.
```

- Ogni risultato: firma (massimo 80 caratteri), `file:riga`, `esportata` o `locale`, `usata in N file`, test `importa <file>`, `nomina <file>` o `nessuno`.
- La seconda riga appare solo con un commento o se il nome esiste in altri file.
- Elenco troncato: la testata aggiunge ` (elenco troncato a 5000 file)`.

Nessun risultato, uscita 1:

```
Riuso: nessuna funzione sopra la soglia per «<obiettivo>» (<N> file letti). Scrivi il codice nuovo o riformula con i nomi tecnici in inglese.
```

`--json`, massimo 16384 byte:

```
{"version":1,"query":"...","concepts":["read","file","json"],"threshold":15.2,
 "results":[{"name","kind","file","line","endLine","signature","exported","comment","score","why":["read:name","json:name","file:params"],
   "usage":{"callerFiles":1,"sample":["..."]},"test":{"file":"...","kind":"importa|nomina"}|null,"alsoIn":6}],
 "scanned":{"files":169,"skipped":2,"truncated":false,"source":"git|walk"}}
```

`comment` massimo 160 caratteri; `sample` massimo 3 file.

Uscite: 0 almeno un risultato o `--help`; 1 nessun risultato; 2 errore d'uso; 3 errore d'ambiente o interno.

Messaggi su stderr, preceduti da `reuse-search: `:
- `obiettivo mancante. Uso: node tools/ptc-local/reuse-search.cjs [--json] [--root DIR] [--limit N] <obiettivo>` (2)
- `opzione sconosciuta: <opt>` (2)
- `--limit deve essere un intero da 1 a 5` (2)
- `obiettivo oltre 300 caratteri` (2)
- `obiettivo senza termini utili` (2), se tutte le parole sono stopword
- `radice non leggibile: <dir>` (3)
- `errore interno: <messaggio>` (3)

Nessun hook usa questo esito come blocco.

## 3. API

`js-symbols.cjs` esporta `{ declarationsOf, exportedNames, commentAbove, paramsText, closeOf }`.

- `declarationsOf(src) -> [{name, kind:'function'|'arrow'|'class'|'method', line, endLine, params, exported}]`. Toglie il BOM, chiama `tokenize(src)`, tiene la profondità delle graffe e riconosce solo a profondità 0:
  - `function N (` e `async function N (`;
  - `const|let|var N = [async] function`, `= (…) =>`, `= ident =>`;
  - `class N`;
  - `module.exports.N =`, `exports.N =`, `export function|const|class N`, seguiti da una funzione o freccia;
  - metodi `N(…) {` e coppie `N: function|freccia` nell'oggetto di `module.exports = {…}`: kind `method`, esportati.

  Escluse funzioni annidate e metodi di classe.
- `exportedNames(tokens) -> Set`: nomi abbreviati e valori `a: b` (segna `b`) di `module.exports = {…}`, `module.exports.N`, `exports.N`, `export {a, b as c}` (segna `a`, `b`), `export default function N`, `export function|const|class N`.
- `paramsText(tokens, i) -> {text, end}`: token tra parentesi bilanciate, senza spazi attorno alla punteggiatura, troncato a 80 caratteri con `…`. Per `x =>` restituisce `x`.
- `closeOf(tokens, i) -> j`: chiusura di `(`, `{` o `[`; se manca, l'ultimo token. `endLine` è la riga della graffa che chiude il corpo oppure, per una freccia senza corpo a graffe, il primo `;` o la fine riga a profondità 0.
- `commentAbove(lines, line) -> string`: righe subito sopra senza righe vuote, `//` oppure `/* … */` e `/** … */`; toglie i marcatori, unisce con uno spazio, tronca a 160 caratteri.

`reuse-search.cjs` esporta `{ parseArgs, splitIdent, stem, wordsOf, queryConcepts, keepFile, listFiles, readSource, buildIndex, usageOf, docFreq, scoreEntry, threshold, rank, formatText, formatJson, search, main, GLOSSARY, LIMITS }`, al massimo circa 6 rami per funzione.

- `parseArgs(argv) -> {goal, json, root, limit}` o lancia `UsageError`.
- `wordsOf(text)`: NFD senza segni diacritici, divisione su `[^A-Za-z0-9$_]`, `splitIdent`, minuscole, via le stopword, `stem`; scarta parole sotto 2 lettere.
- `queryConcepts(goal) -> [{word, forms:Set}]`: massimo 12 concetti; `forms` è lo stem più le espansioni del glossario, anch'esse passate per stem.
- `keepFile(rel)`: estensione di `isSupported`, nessun segmento escluso, niente `.min.js` né `.bundle.js`.
- `listFiles(root) -> {files, truncated, source}`: `gitFiles`, altrimenti `walkFiles`.
- `readSource(root, rel) -> string|null`: lstat; null se symlink, non file regolare, oltre 262144 byte, realpath fuori dalla radice o lettura fallita.
- `buildIndex(root, files) -> {entries, tokensByFile, depsByFile, skipped}`: voci dai file non di test; dei file di test solo token e dipendenze; un errore di tokenizzazione conta il file tra i saltati. Mai `require` né `eval`.
- `usageOf(entry, index) -> {callerFiles, sample, test}`:
  - chiamante: altro file non di test che risolve il modulo con `resolveSpec` e nomina il nome (`countIdent > 0`); il file stesso conta se `countIdent >= 2`;
  - test `importa`: il file di test risolve il modulo e nomina il nome;
  - test `nomina`: non risolve il modulo, ma `countIdent(name) > 0`, non dichiara una funzione omonima e `countTextual` del nome base del modulo è maggiore di 0;
  - se sono possibili entrambi vale `importa`.
- `docFreq(concepts, entries)`: numero di voci con una forma del concetto nel nome o nel commento.
- `rank(scored, limit)`: unisce per nome tenendo la voce migliore, le altre in `alsoIn`; poi ordina e taglia.
- `search(root, goal, {limit}) -> res`; `main(argv, {stdout, stderr, cwd}) -> exitCode`.

## 4. Punteggio

`splitIdent`: `name.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2')`, divisione su `_`, `$`, `-` e spazi, minuscole. Una parola con cifre produce la parola intera e il prefisso di lettere: `sha256` dà `sha256` e `sha`.

`stem`: parole di 3 lettere o meno invariate. Altrimenti si toglie al massimo un suffisso, il primo di questo elenco che lascia almeno 3 lettere: `azione azioni mente ando endo ing ly are ere ire ato ata ati ate ers es ed er s a e i o`. `s` non si toglie dopo `ss`. Esempi: `files` e `file` danno `fil`; `parsing`, `parsed`, `parse` danno `pars`; `canonically` dà `canonical`; `processes` dà `process`.

Stopword:

```
il lo la i gli le un una uno di da in con su per tra fra che e o a al allo alla ai agli alle del dello della dei degli delle nel nello nella nei nelle come cosa serve voglio devo anche se non piu
the a an of to for in on with and or is are be that this it from by as at into its if not
funzione funzioni function functions func fn helper metodo method codice code esistente existing usa use usare util utility
```

Glossario, costante `GLOSSARY` (chiavi passate per `stem` al caricamento, valori inglesi). Si applica alla richiesta e alle parole dei commenti:

```
leggere leggi legge lettura -> read load
scrivere scrivi scrive scrittura salva salvare -> write save
cartella directory -> dir directory
percorso percorsi -> path
reale -> real realpath
collegamento symlink -> symlink link realpath
radice -> root
impronta hash -> hash sha fingerprint
confronta confronto -> compare diff equal
elenca elenco lista -> list
cerca trova -> find search locate match
rimuovi elimina cancella -> remove delete unlink
copia -> copy
sposta rinomina -> rename move
esegui lancia avvia -> run exec spawn
comando -> command cmd
prova test -> test
verifica controlla valida -> check validate verify
errore -> error fail
atomico atomica -> atomic
sicuro -> secure safe
dentro interno -> inside
ramo -> branch
modifiche differenze -> diff change patch
riga righe -> line
testo -> text
conta -> count
dimensione -> size bytes
limite tetto massimo -> limit max cap
scadenza -> timeout deadline
chiave chiavi -> key
valore -> value
ordina ordinate -> sort sorted
canonico canonica -> canonical
serializza -> serialize stringify canonical
analizza -> parse tokenize
estrai -> extract
dipendenze -> deps dependencies require import
importa -> import require
esporta -> export
modulo -> module
opzioni -> options flags
argomenti -> args
ambiente -> env
memorizza archivio -> cache store
crea -> create make new
stato -> state status
piano -> plan
ricevuta -> receipt
fase -> stage
consegna -> delivery
candidato -> candidate
isolamento -> isolation
installa -> install
registra registro -> log record
messaggio -> message
formatta -> format
tronca taglia -> truncate slice cap
unisci -> merge join
dividi -> split
normalizza -> normalize
ignorato ignorati -> ignore ignored
vietato -> deny denied
voci -> entries
repository repo -> repo repository git
configuration -> config
arguments -> args
parameters -> params
```

Peso di un concetto: il massimo tra i campi in cui compare una sua forma. Nome 3, commento 2, parametri 1, percorso (nome base e cartella madre) 1.

- `idf(c) = ln((N+1)/(df(c)+1))`, N numero di voci. `base = Σ w(c) * idf(c)`. L'utilizzo si calcola solo per le prime 20 voci per base.
- `mult = (exported ? 1.2 : 1.0) * (1 + 0.05 * min(callerFiles, 4))`; `score = base * mult`.
- `threshold(N) = 1.95 * ln(N+1)`, e almeno un concetto deve comparire nel nome o nel commento.
- Ordine: punteggio decrescente, esportata, più chiamanti, test presente, percorso più corto, nome.

I numeri sono il punto di partenza: la fase di misura può cambiare solo i pesi, il fattore 1,95 e il glossario, usando le sole richieste di taratura, e lo dichiara nell'handoff.

## 5. Confini

- File: `execFileSync('git', ['-c','core.quotepath=off','ls-files','-z','--cached','--others','--exclude-standard'], {cwd: root, timeout: 10000, maxBuffer: 16777216, windowsHide: true, stdio: ['ignore','pipe','ignore']})`, senza shell.
- Ripiego senza Git: `readdirSync` con `withFileTypes`, mai symlink, profondità massima 16, massimo 20000 voci viste, `source: walk`.
- Segmenti esclusi: `node_modules .git .icm target dist build coverage vendor fixtures .claude-routing-backups caronte-routing claude-routing-work`.
- File di test: `/(^|\/)(tests?|__tests__)\//` o `/\.(test|spec)\.[cm]?js$/`. Mai candidati.
- Tetti: 5000 file; 262144 byte per file, oltre si salta; 33554432 byte in totale, oltre si tronca.
- Symlink mai letti; il realpath di ogni file sta dentro il realpath della radice. `inside()` locale di 3 righe, uguale a ptc-local.cjs:236, che non è esportata: duplicazione dichiarata.
- File illeggibili o non tokenizzabili: saltati e contati.
- Windows: percorsi in uscita con `/`; righe divise con `/\r?\n/`; BOM tolto; estensione in minuscolo.
- Nessuna scrittura su disco.

## 6. Misura della pertinenza

| # | Richiesta | Funzioni accettate | Insieme |
|---|---|---|---|
| T1 | leggi un file JSON | readJson: .claude/routing/attempts.cjs, .claude/routing/light-path.cjs, .claude/routing/quality-receipt.cjs, auto-update.cjs, tools/ptc-bench/live-v3.cjs, tools/ptc-bench/ptc-bench.cjs, tools/caronte-bench/bench.cjs | taratura |
| T2 | write a file atomically | atomicWrite: install.cjs, tools/ptc-bench/live-v3.cjs, tools/ptc-bench/ptc-bench.cjs | taratura |
| T3 | calcola l'hash sha256 di un buffer | sha256: isolation.cjs, isolated-delivery.cjs, .claude/routing/light-path.cjs, tools/caronte-bench/bench.cjs; hash: .claude/routing/icm.cjs, install.cjs; sha: tools/ptc-local/ptc-local.cjs, tools/ptc-local/ptc-mcp-server.cjs | da parte |
| T4 | run a git command and return stdout | git: .claude/routing/delivery.cjs, .claude/routing/light-path.cjs, isolation.cjs, isolated-delivery.cjs, repository-setup.cjs, auto-update.cjs, tools/ptc-bench/ptc-bench.cjs; gitOut: tools/caronte-bench/bench.cjs | taratura |
| T5 | percorso reale seguendo i symlink anche se il file non esiste | realResolve: .claude/routing/delivery.cjs; realOf: tools/ptc-local/ptc-mcp-server.cjs | taratura |
| T6 | tokenize JavaScript source | tokenize: tools/ptc-local/js-deps.cjs | taratura |
| T7 | estrai le dipendenze require e import | extractDeps: tools/ptc-local/js-deps.cjs | taratura |
| T8 | canonical JSON serialization with sorted keys | canonical: tools/ptc-local/ptc-local.cjs, tools/ptc-local/recipe-index.cjs | da parte |
| T9 | valida un piano PTC | validatePlan: tools/ptc-local/ptc-local.cjs | taratura |
| T10 | find the git directory of a repository | resolveGitDir: tools/ptc-local/ptc-local.cjs | da parte |
| T11 | crea una cache con limite di voci e byte | createCache: tools/ptc-local/cache.cjs | da parte |
| T12 | node flags to run TypeScript tests | nodeTypeScriptFlags: .claude/routing/delivery.cjs | taratura |

Senza risultati attesi (uscita 1): N1 «calcola l'IVA di una fattura»; N2 «connect to a PostgreSQL database and run migrations»; N3 «converti un'immagine PNG in JPEG»; N4 «pair a Bluetooth device».

Soglie: funzione attesa tra i primi 5 in almeno 10 su 12; almeno 3 su 4 da parte (T3, T8, T10, T11); tutte le negative vuote; almeno 6 su 12 al primo posto, riportato ma non bloccante.

Le richieste da parte non servono a tarare. Se falliscono, non si aggiungono le loro parole al glossario: ci si ferma. Limite dichiarato: glossario e richieste hanno lo stesso autore, quindi la misura non è tarata ma non è cieca.

Una richiesta è «non valutabile», e si toglie dal denominatore, se nessuna funzione accettata esiste più nei file indicati (controllo con `declarationsOf`). Le soglie diventano proporzionali. Sotto 8 valutabili il test fallisce con un messaggio che chiede di aggiornare le richieste (nota del coordinatore: la proposta era di saltarlo, ma nel progetto nessun test si salta per passare).

## 7. Casi di test

`tests/js-symbols.test.cjs`, in memoria:
- S1 `function a(x, y = 1)`, `async function b()`: nome, kind, riga, params.
- S2 `const c = (p) => …`, `const d = function () {}`, `let e = x => x`, `const f = async () => {}`.
- S3 `class K {}` kind class; i suoi metodi non sono elencati.
- S4 funzioni annidate, `function` in stringa, template `${}` o commento non elencate.
- S5 `module.exports = { a, b: c, m(x) {}, n: () => 1 }`: esportati `a` e `c`; `m`, `n` kind method.
- S6 `module.exports.x = function(){}`, `exports.y = () => 0`, `export function z(){}`, `export const w = () => 0`, `export { q as r }` segna `q`.
- S7 `commentAbove`: `//` contigue, `/** … */`, riga vuota che stacca, troncamento a 160.
- S8 CRLF e BOM: righe corrette.
- S9 `endLine` su più righe e per una freccia su una riga.
- S10 `paramsText` tronca a 80 con `…`; parentesi non chiuse senza errore.

`tests/reuse-search.test.cjs`, cartelle temporanee:
- R1 `splitIdent` su readJSONFile, resolveGitDir, sha256, snake_case, `$x`.
- R2 tabella di `stem`.
- R3 `queryConcepts`: stopword, accenti, espansione di «leggi»; «funzione» scartata.
- R4 a parità di parole l'esportata precede la locale.
- R5 nessuna funzione pertinente: uscita 1, messaggio esatto, `results: []` con `--json`.
- R6 massimo 5 risultati; `--limit 7`, `--limit 0`, opzione sconosciuta: uscita 2 e messaggio esatto.
- R7 stesso nome in 3 file: un risultato con `alsoIn: 2`.
- R8 chiamanti via require relativo; test `importa`, `nomina` con `require(path.join(...))`, `nessuno` se il test dichiara una funzione omonima.
- R9 con Git, un file in .gitignore non è indicizzato.
- R10 senza Git, node_modules, .icm, target e fixtures esclusi.
- R11 symlink verso un file esterno non letto (si salta solo se `symlinkSync` è negato, come su Windows senza privilegi).
- R12 file oltre 262144 byte saltato e contato; tetto dei file con `truncated: true`, iniettato con `LIMITS`.
- R13 sintassi rotta o file illeggibile: saltato senza errori.
- R14 testo entro 2048 byte e JSON entro 16384 con commenti e firme lunghi.
- R15 un file che, se eseguito, scriverebbe un marcatore: il marcatore non esiste.
- R16 obiettivo mancante, oltre 300 caratteri, solo stopword (2); radice inesistente (3); `--help` (0).
- R17 percorsi con `/`.

`tests/reuse-search-relevance.test.cjs`, repository reale, senza asserzioni su posizioni esatte o conteggi totali:
- Q1 le 12 richieste con le soglie; Q2 le 4 negative; Q3 `scanned.files >= 100`, `truncated === false`; Q4 ogni testo entro 2048 byte.

## 8. Testi esatti

`.claude/skills/procedure/references/feature.md`, riga Input di P1:

```text
- Input: richiesta, fatti della conversazione e codice esistente letto in modo mirato; prima di prevedere funzioni nuove in JavaScript, `node tools/ptc-local/reuse-search.cjs "<obiettivo>"` elenca fino a 5 funzioni esistenti con file, uso e test (suggerimento, non vincolo; uscita 1 = nessun candidato).
```

`CHANGELOG.md`, prima sezione:

```text
## Ricerca dei componenti da riusare

- `tools/ptc-local/reuse-search.cjs` riceve un obiettivo in italiano o in inglese e restituisce al massimo 5 funzioni JavaScript esistenti (.js, .cjs, .mjs), con file e riga, firma, export, file che le usano e test (`importa` o `nomina`); `--json` per l'uscita strutturata. Nessun modello, nessuna dipendenza, nessuno stato: indice in memoria a ogni esecuzione.
- Punteggio lessicale pesato per rarità su nome, commento, parametri e percorso, con un glossario tecnico italiano-inglese esplicito; le funzioni esportate pesano di più. Sotto la soglia non suggerisce nulla (uscita 1).
- Limiti: solo dichiarazioni di primo livello e metodi di `module.exports` (niente metodi di classe né funzioni annidate); parole fuori dal glossario non collegano le due lingue; file ignorati da Git, node_modules, .icm, target, symlink e file oltre 256 KB esclusi; 5000 file al massimo. Un risultato sostenuto da una sola parola si mostra solo se più della metà delle parole della richiesta esiste nel progetto: una richiesta pertinente con parole rare accanto a un solo nome noto può restare senza risultati, e una richiesta estranea fatta di parole comuni del progetto può ancora riceverne. Pertinenza misurata su 12 richieste reali di Caronte (soglia 10/12, 3/4 su quelle tenute da parte) e 4 richieste senza risultati.
- La procedura feature lo indica al passo P1. Il riuso resta un suggerimento: nessun controllo lo impone.

```

## 9. Fasi

- F1 js-symbols: modulo e test S1-S10.
- F2 reuse-search: nucleo, CLI e test R1-R17, costanti del punto 4.
- F3 misura: test Q1-Q4; nell'handoff tabella richiesta, posizione, punteggio, soglia, richieste da parte eseguite una sola volta dopo la taratura, tempo (atteso sotto 3 secondi).
- F4 documenti: feature.md, CHANGELOG, previous-files.json; test procedure-skill, kit-extra-assets, ptc-v3-install. Esente da mutator.
- F1, F2 e F3 (se tocca costanti): crapper CRAP < 10, mutator light, Dryer motivato, con ricevuta di qualità.

## 10. Regola aggiunta dopo la prima misura

Testo di decisione-opus. Prima misura: 11 su 12, 4 su 4 da parte, 9 al primo posto, ma due negative su quattro (la prima e la quarta) davano risultati sostenuti da una sola parola nota («calcola» in un commento, «pair» in un nome), mentre le altre parole non esistono nel progetto. Pretendere sempre due concetti perderebbe la richiesta «tokenize JavaScript source». Questa decisione autorizza una regola, oltre a pesi, soglia e glossario del punto 4.

Regola: un risultato sostenuto da un solo concetto vale solo se più della metà dei concetti della richiesta compare nel progetto.

- Funzione nuova, pura ed esportata: `majorityKnown(dfs) -> boolean`, cioè `2 * dfs.filter((d) => d > 0).length > dfs.length`.
- In `scoreAll`, nel filtro che tiene `s.core`, prima dell'ordinamento e del taglio a `TOP_USAGE`: `core && (majorityKnown(dfs) || why.length >= 2)`.
- Metà non basta. Con un solo concetto nulla cambia. Invariati scoreEntry, threshold, rank, search e i formati.
- Effetto atteso, dai dati della prima misura: taratura invariata (7 su 8, fallisce «run a git command and return stdout», da dichiarare), negative 4 su 4.

Casi di test in `tests/reuse-search.test.cjs`:
- R18 `majorityKnown`: false per `[3,0,0]`, `[2,0]`, `[1,1,0,0]`, `[0]`, `[]`; true per `[1,1,0]`, `[5]`, `[1,1,1,0]`, `[2,3]`.
- R19 con `function pairRecords(list) {}` esportata e riempimento: `pair records` la trova, `pair a Bluetooth device` dà `[]`.
- R20 con `function pairItems(device) {}`: `pair a Bluetooth device` trova pairItems con `why` `pair:name` e `devic:params`.
- R21 con `function tokenize(src) {}` e voci con «script» e «source» nel nome: `tokenize JavaScript source` trova tokenize con il solo `tokeniz:name`.

Nuovo insieme da parte, mai eseguito prima della modifica e poi eseguito una sola volta. Soglia: almeno 3 positive su 4 tra i primi 5 e almeno 3 negative su 4 vuote. Sotto soglia ci si ferma, senza ritoccare glossario, pesi o regola sulle loro parole.

| Codice | Richiesta | Funzioni accettate |
|---|---|---|
| P1 | commento sopra una dichiarazione | commentAbove: tools/ptc-local/js-symbols.cjs |
| P2 | dividi un identificatore in parole | splitIdent: tools/ptc-local/reuse-search.cjs |
| P3 | check whether a path is inside a root directory | inside: tools/ptc-local/ptc-local.cjs, tools/ptc-local/reuse-search.cjs, .claude/routing/icm.cjs, .claude/routing/isolation-guard.cjs |
| P4 | list files by walking a directory tree | walkFiles: tools/ptc-local/ptc-local.cjs; listFiles: tools/ptc-local/reuse-search.cjs |
| M1 | send the user a confirmation email | nessuna |
| M2 | ordina una playlist di canzoni per artista | nessuna |
| M3 | convert Celsius temperature to Fahrenheit | nessuna |
| M4 | prenota un tavolo al ristorante | nessuna |

Nota del coordinatore: la richiesta T2 riesce anche grazie a «atomically», aggiunta al glossario in taratura. Le richieste P e M entrano nel test di pertinenza con le loro soglie.
