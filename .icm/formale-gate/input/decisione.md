# Decisione P02: modelli TLA+ e Z3, strumenti con impronta, gate formale, CI

Fonte: decisione-opus; correzioni del coordinatore marcate [C]. Fatti in [fatti.md](fatti.md). Sorgenti dei modelli in `/tmp/lab/zip` (si copiano, non si riscrivono).

## Scelte
- D1. `formal/**` e `tools/formal-tools/**` non si distribuiscono (kitAsset di install.cjs li esclude già): lo fissa un'asserzione nuova in `tests/kit-extra-assets.test.cjs`.
- D2. Modelli copiati senza modifiche in `formal/tla/` (Lifecycle.tla, ApplyBoundary.tla, 27 .cfg); la tabella di `tlc/run.py:11-36` diventa `formal/tla/cases.json`. `formal/.gitattributes` con `* text eol=lf`.
- D3. Query Z3 generate in JavaScript: `formal/z3/smt.cjs` (combinatori, testo) e `formal/z3/queries.cjs` (184 query). Oracolo `formal/z3/expected.json` (id, property, kind, expected, sha256 da smt-results.json). Lo sha è del testo salvato, che ha `(get-model)` solo quando l'esito atteso è sat. Nessun .smt2 nel repository. Se gli sha non tornano tutti, la fase è BLOCCATO con l'elenco.
- D4. Z3 si giudica sulla prima riga non vuota dell'output (`sat`/`unsat` uguale a expected), non sull'exit code. unknown, timeout, vuoto, errore: mai ok.
- D5. TLC: ok solo se non in timeout, output non vuoto, exit uguale all'atteso, marcatore presente e, con exit atteso 0, coda 0. Comando di run.py:48-50, metadir temporanea per caso, cwd `formal/tla`, nessuna shell.
- D6. I test citati si leggono con un reporter proprio `formal/test-reporter.cjs` (percorso relativo `./formal/test-reporter.cjs`, cwd root, destinazione su file temporaneo). Solo test di livello 0, chiave (file posix relativo, nome esatto). [C] NODE_TEST_CONTEXT va tolto dall'ambiente del figlio, altrimenti un gate avviato dentro node:test non esegue nulla.
- D7. Una copertura può avere `"difetto": "R1"`: con difetto `aperto` il test non copre il caso; con `corretto` sì. Se il titolo inizia con `<id>:` e l'id è nel registro, `difetto` deve coincidere. Un difetto aperto con `proprieta === P`, o citato in un caso di P, rende P «non verificata».
- D8. Test saltato: proprietà «non verificata», non fatale senza `--strict`. Con `--strict` sono fatali anche casi mancanti, saltati e difetti aperti.
- D9. Strumenti in `CARONTE_FORMAL_TOOLS` oppure `~/.caronte/formal-tools`. curl (`curl.exe` su win32), sha256 verificato prima di aprire, scrittura atomica. Da uno zip Z3 si estraggono solo `bin/z3` oppure, su win32, `bin/z3.exe` e `bin/*.dll`. Lo sha del binario estratto va in `manifest.json` e `check` lo ricontrolla.
- D10. Un pool con limite max(1, CPU-1) per casi TLC e query Z3; i test citati partono dopo.
- D11. Integrità (exit 2): ogni caso di cases.json e ogni query appartiene ad almeno una proprietà e ogni id citato esiste.
- D12. `--property` limita casi, query e test; un caso condiviso gira una volta sola.
- D13. Test unitari con dipendenze iniettate: niente Java né rete.
- D14. [C] Le query Z3 si assegnano con il campo `property` di expected.json, non con prefissi. In properties.json `z3` è `true` o `false`.
- D15. [C] R6b ha `proprieta` F07 nel registro e caso T02 sotto F02: è ammesso (il difetto conta per entrambe). Il registro della PR 1 non si tocca.
- D16. [C] Il registro ha 12 difetti.

## File per fase
| fase | profilo | file | dipende da | qualità |
|---|---|---|---|---|
| 01_modelli | implementazione-haiku | formal/tla/** (2 .tla, 27 .cfg, cases.json), formal/.gitattributes, formal/README.md, tests/formal-models.test.cjs | - | no: dati e documentazione |
| 02_query | implementazione-sonnet | formal/z3/smt.cjs, formal/z3/queries.cjs, formal/z3/expected.json, tests/formal-z3-queries.test.cjs | - | sì |
| 03_strumenti | implementazione-sonnet | tools/formal-tools/formal-tools.cjs, tools/formal-tools/zip.cjs, tests/formal-tools.test.cjs, tests/kit-extra-assets.test.cjs | - | sì |
| 04_giudizi | implementazione-sonnet | formal/lib/judge.cjs, formal/lib/pool.cjs, tests/formal-judge.test.cjs | - | sì |
| 05_copertura | implementazione-sonnet | formal/lib/coverage.cjs, formal/test-reporter.cjs, formal/properties.json, tests/formal-coverage.test.cjs | 01, 02 | sì |
| 06_gate | implementazione-sonnet | formal/gate.cjs, tests/formal-gate.test.cjs, .github/workflows/tests.yml | 03, 04, 05 | sì (gate.cjs) |

01-04 hanno file disgiunti e possono procedere in parallelo. Verify di ogni fase: `node --test <test della fase>` e, per le fasi con codice, anche `node .claude/routing/quality-receipt.cjs check <dir-fase> --tests <test della fase>` (stessa forma usata in .icm/avviso-isolamento/run.json); output `output/quality.json` e `output/review.json` della fase.

## API
### tools/formal-tools/zip.cjs (puro)
- `readEntries(buf) -> [{name, method, compressedSize, size, offset, crc32}]`; errori `zip non valido: EOCD assente`, `zip64 non supportato`.
- `extract(buf, entry) -> Buffer`: metodo 0 e 8; errori `metodo zip non supportato: <n>`, `dimensione errata per <name>`.
### tools/formal-tools/formal-tools.cjs
- Costanti `TLA` {version, url, sha256} e `Z3` {version, assets per linux-x64 (glibc 2.35), linux-arm64 (glibc 2.34), darwin-x64, darwin-arm64, win32-x64, win32-arm64} con gli sha di fatti.md.
- Pure: `toolsRoot(env, home)`, `assetFor(platform, arch, glibc)` (errori `piattaforma non coperta: <p>-<a>`, `glibc <v> troppo vecchia: serve >= <min>`), `parseJavaVersion(text) -> number|null` (`1.8.0_382` 8, `21.0.5` 21; ignora le righe `Picked up JAVA_TOOL_OPTIONS`), `javaCommand(env, exists, platform)`.
- Con dipendenze iniettabili {root, platform, arch, glibc, download, run, assets, env}: `install(opts)` idempotente (errore `sha256 errato per <url>: atteso <a>, ottenuto <b>` e file parziale rimosso; rename con 3 tentativi su EPERM/EBUSY; chmod 755 su POSIX; manifest atomico; infine `z3 -version`), `check(opts) -> {ok, tools, errors}`, `resolve(opts) -> {java, jar, z3}` che lancia gli errori di check.
- manifest.json: `{"version":1,"tla2tools":{"path","sha256"},"z3":{"version","asset","zipSha256","path","sha256"}}` con percorsi relativi alla root degli strumenti.
- CLI `install|check|path [--json]`: 0 ok; 1 strumento mancante o non valido, Java assente o vecchio, piattaforma non coperta, download fallito; 2 uso errato. Messaggi: `Java non trovato: installa un JDK >= 11 (es. Temurin 21) o imposta JAVA_HOME`; `Java 11 o superiore richiesto: trovato <n>`; `strumento mancante: <nome>; esegui node tools/formal-tools/formal-tools.cjs install`; `curl non disponibile o download fallito (<code>): <url>`.
### formal/lib/judge.cjs (puro)
- `parseStats(out) -> {generated, distinct, remaining}|null` (ultima corrispondenza della regex di run.py:55, tollera \r\n).
- `judgeTlc({id, exit, marker}, {code, out, timedOut, error}) -> {ok, reason}`; reason: `timeout`, `avvio fallito: <msg>`, `output vuoto`, `exit <x> atteso <y>`, `marcatore assente`, `coda non vuota: <n>`, `null`. Statistiche assenti con exit atteso 0: `statistiche assenti`.
- `judgeZ3({expected}, r) -> {ok, reason}`, `parseVerdict(out)`, `tlcArgs(jar, c, metadir)` = `['-XX:+UseParallelGC','-cp',jar,'tlc2.TLC','-workers','1','-config',c.id+'.cfg','-metadir',metadir,c.module]`, `z3Args(sec)` = `['-smt2','-in','-T:'+sec]`.
### formal/lib/pool.cjs
- `runPool(tasks, limit)` risultati in ordine, mai più di limit insieme; `defaultLimit(os)`.
### formal/test-reporter.cjs
- `module.exports = async function*(source)`, una riga JSON `{file, name, status: pass|fail|skip|todo}` per test di livello 0; `module.exports.toRecord(event, root)` pura.
### formal/lib/coverage.cjs (puro)
- `validateProperties(props, cases, queries, findings) -> errors[]`; `indexResults(lines) -> {index: Map, errors}`; `judgeCode(prop, index, findings) -> {coperti, mancanti, aperti, saltati, falliti, assenti}`; `propertyStatus({modello, mutanti, codice}, strict) -> {stato: 'verificata'|'non verificata', fatale, motivi}`.
### formal/gate.cjs
- `node formal/gate.cjs [--property F01,F02] [--json <file>] [--strict] [--timeout-tlc 120] [--timeout-z3 60]`.
- Esporta `main(argv, deps)` (deps iniettabili: tools, spawn, write, out, cwd) e `plan(props, filter)`.
- Exit 0 nessun errore fatale; 1 errore fatale, strumento mancante, timeout, `testo della query <id> diverso dall'atteso`; 2 uso errato, properties.json malformato, `proprietà ignota: F99`.
- Stdout: una riga per proprietà (`F01 non verificata: T04 senza test; difetto aperto R1`) e `gate formale: <v>/<n> verificate, exit <x>`.
- JSON: `{version, strict, tools, properties:[{id, stato, modello:{ok,casi,query}, mutanti:{ok,casi,query}, codice, motivi}], esito:{exit, verificate, totale, errori}}`; ogni caso `{id, ok, exit, ms, reason}`.
- Query `safety`, `nonvacuity`, `boundary` = modello; `mutation` = mutanti. Casi `regge` e `raggiungibilita` = modello; `mutante` = mutanti.
### formal/tla/cases.json
- `{"version":1,"tlc":"1.7.4","cases":[{"id","module","exit","marker","tipo"}]}`, tipo `regge` (exit 0), `raggiungibilita` (PROBE_*, AB_PROBE_*), `mutante` (gli altri).

## formal/properties.json
`{"version":1,"registry":"tests/fixtures/formal/findings.json","properties":{"F01":{"titolo","tlc":{"regge":[],"mutanti":[],"raggiungibilita":[]},"z3":false,"casi":{"T03":[{"file","test","difetto"}],"T04":[]}}}}`

| P | titolo | regge | mutanti | raggiungibilità | z3 | casi |
|---|---|---|---|---|---|---|
| F01 | Una sola delega e un solo worker per generazione | NONE, EXPANDED | SPLIT | PROBE_NeverSecondGen | no | T03 T04 T18 T22 |
| F02 | Permessi legati a sessione, generazione e policy correnti | NONE, EXPANDED | REPLAY SESSION REVOKE POLICY | - | no | T02 T05 T06 T20 T22 T25 T32 |
| F03 | Risorse nell'intersezione di profilo, piano e host | NONE, EXPANDED | SCOPE | - | sì | T08 T09 T22 |
| F04 | PTC in sola lettura e su input ancora autorizzati | - | - | - | sì | T10 T11 T12 T22 T30 |
| F05 | Fase chiusa solo con prove ancora valide | - | - | - | sì | T13 T22 |
| F06 | Applicazione solo del candidato revisionato | NONE, EXPANDED, AB_NONE | FREEZE EVIDENCE RECOVERY RECOVERY_ONCE AB_BLIND AB_PARTIAL AB_ROLLBACK AB_STALE AB_FOREIGN | PROBE_NeverApplied PROBE_NeverRecovered AB_PROBE_NeverSuspendedPartial AB_PROBE_NeverSuspendedTarget | sì | T14 T15 T16 T22 T31 |
| F07 | Consumi e prenotazioni entro il limite | - | - | - | sì | T17 T18 T22 T29 |
| F08 | Ogni richiesta ammessa arriva a un esito o a una sospensione | LIVE, EXPANDED_LIVE | UNFAIR FREEZE | PROBE_NeverSuspendedWithPending | no | T07 T20 T22 T32 |
| F09 | Nessun diniego esistente diventa un permesso | - | - | - | sì | T01 T19 T21 T22 |
| F10 | Continuazione autonoma solo con approvazione valida | - | - | - | sì | T22 T27 T28 T29 T32 |
| F11 | Il debito di qualità non sparisce senza prova | - | - | - | sì | T22 T23 T24 T25 T26 T32 |

Copertura iniziale (titoli esatti copiati dai file di test): T03/F01 R1; T05/F02 R2a e R2b; T23/F11 R3a; T24/F11 R3b (tests/formal-baseline-routing.test.cjs); T30/F04 R4; T13/F05 R5; T17/F07 R6a; T02/F02 R6b; T27/F10 R7a e R7c; T28/F10 R7b (tests/formal-baseline-tools.test.cjs). Ogni altro caso ha lista vuota. Esito iniziale: 0/11 verificate, exit 0, modelli e mutanti ok.

## Test da scrivere
- formal-models: 27 casi unici; ogni .cfg e modulo esiste; ogni .cfg citato; exit in {0,12,13}; tipo coerente; AB_* con ApplyBoundary; marcatore non vuoto.
- formal-z3-queries: 184 query uniche, 22/144/17/1 per kind, tutti gli sha uguali a expected.json, testo alterato dà sha diverso, combinatori su input minimi.
- formal-tools (zip costruito nel test): sei piattaforme, freebsd, glibc 2.31, versioni Java, Java assente e vecchio, JAVA_HOME e .exe, toolsRoot, install ok/sha errato/download fallito/seconda esecuzione senza download, binario alterato, zip senza EOCD, metodo 99, stored e deflated, CLI ignota.
- kit-extra-assets: kitAsset di formal/gate.cjs, formal/properties.json, tools/formal-tools/formal-tools.cjs è false.
- formal-judge: tutti i reason di TLC e Z3, exit 12 e 13 attesi, \r\n, numeri con virgola, argomenti esatti, pool (concorrenza massima, ordine, limite 1).
- formal-coverage: properties.json reale valido; errori (caso orfano, query orfana, difetto diverso dal titolo o assente); toRecord (annidato, skip, todo, percorso Windows); judgeCode in tutti gli stati; propertyStatus con e senza strict; duplicati.
- formal-gate (strumenti e spawn finti): tutto ok con strict, mutante non scoperto, timeout TLC, unknown Z3, sha query alterato, strumenti mancanti, Java assente, test saltato e difetto aperto con e senza --strict, F99, --property F01 esegue solo i suoi casi, FREEZE una sola volta, formato JSON, argomento ignoto.

## Job CI `formal` in .github/workflows/tests.yml (il job `test` resta identico)
matrix os ubuntu-latest e windows-latest, fail-fast false, timeout-minutes 30; checkout fetch-depth 0; setup-node 24; setup-java@v4 temurin 21; git config come nel job test; actions/cache@v4 su `~/.caronte/formal-tools` con chiave `formal-tools-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('tools/formal-tools/formal-tools.cjs') }}`; `node tools/formal-tools/formal-tools.cjs install`; `... check`; `node formal/gate.cjs --json formal-report.json`; upload-artifact@v4 con `if: always()` di formal-report.json, nome `formal-report-${{ matrix.os }}`.

## Criteri
- c1..c7: i test mirati di ogni fase. c8: suite completa in CI. c9: `formal-tools.cjs install && check` con strumenti reali. c10: gate reale exit 0 con tutti i modelli e mutanti ok. c11: `--strict` oggi esce con 1. c12: ricevute di qualità. c13: job formal verde su ubuntu e windows. c9-c11 li esegue l'orchestratore.

## Casi limite Windows
curl.exe, windowsHide, nessuna shell; percorso relativo del reporter; `\` normalizzato; rename ritentato; .gitattributes eol=lf; metadir corta sotto tmpdir rimossa con maxRetries; child.kill diretto sulla JVM.

## Rischi
I modelli descrivono il protocollo voluto: da soli non provano il codice (dirlo in formal/README.md). Rinominare un test citato lo rende «assente» con exit 1: voluto, scriverlo nel README. Mutator su queries.cjs: ogni mutante cambia uno sha e muore subito.
