# Decisione: controllo qualità per TypeScript (node, vitest, jest) con TLA+ e Z3

Testo di decisione-opus riportato dal coordinatore. I punti segnati [E] sono emendamenti nati dalle verifiche sul repository.

Scelta: un registro dei runner fatto di dati (`rules.cjs`) e funzioni pure (`runners.cjs`), usato da ub-quality, bail-runner e quality-receipt. `node --test` resta identico. La scelta dei test diventa prudente: si seguono tutti i candidati e ogni caso non provabile tiene il test. I modelli formali hanno una suite propria.

## 1. File

[E1] I moduli nuovi stanno in `.claude/routing/`, non in `tools/ub-quality/`: `quality-receipt.cjs` è in `.claude/routing/` e viene distribuito; install.cjs copia da solo tutto `.claude/`, mentre di `tools/ub-quality/` copia solo due file elencati per nome. Così install.cjs non cambia.

Nuovi:

- `.claude/routing/rules.cjs`: solo dati (estensioni seguite, estensioni foglia, mappa .js→.ts, parole opache, prefissi dei runner). Lo leggono il codice e il generatore delle query Z3.
- `.claude/routing/runners.cjs`: funzioni pure del registro. Python e Java saranno nuove voci.
- `formal/suites/ts-quality.json`; `formal/ts-quality/` con `properties.json`, `findings.json`, `cases.json`, `expected.json`, `queries.cjs`, `tla/QualityReceipt.tla` e i `.cfg`.
- `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`, `tests/ub-quality-select-ts.test.cjs`, `tests/quality-receipt-runners.test.cjs`, `tests/formal-ts-quality.test.cjs`.
- `docs/confronto-formale.md`; una voce in `docs/decisioni/`.

Modificati: `tools/ub-quality/ub-quality.cjs`, `tools/ub-quality/bail-runner.cjs`, `.claude/routing/quality-receipt.cjs`, `formal/gate.cjs` (solo `--suite`), `.claude/routing/light-path.cjs` (due espressioni), `.claude/routing/policy.json`, `.github/workflows/tests.yml` (un passo per la suite), testi del punto 10, `previous-files.json` (hash precedenti dei file distribuiti).

Non toccati: install.cjs, validate-agent-brief.cjs, icm.cjs, delivery.cjs (si importano `nodeTypeScriptFlags` e `testCommand`), formal/properties.json, formal/tla/, formal/z3/, i test che contano 27 casi e 184 query, CLAUDE.md.

## 2. Runner

Il testCommand si divide su `\s+`; niente virgolette, niente shell. Si lancia sempre `process.execPath` con un array.

| nome | testCommand accettato | esecuzione (dopo node) | copertura (dopo node) |
|---|---|---|---|
| node | `node --test <t1> ... <tn>`; i token che iniziano con `-` sono tollerati e ignorati come oggi | `[...tsFlags, '--test', ...tests]` | `[...tsFlags, '--test', '--experimental-test-coverage', '--test-reporter=lcov', '--test-reporter-destination=coverage/lcov.info', ...tests]` |
| vitest | `node node_modules/vitest/vitest.mjs run <t1> ... <tn>`; nessun token `-` dopo il prefisso | `['node_modules/vitest/vitest.mjs', 'run', ...tests]` | esecuzione + `'--coverage.enabled', '--coverage.reporter=lcovonly', '--coverage.reportsDirectory=coverage', ...sources.map(s => '--coverage.include=' + s)`, più `'--coverage.provider=istanbul'` se c'è solo istanbul |
| jest | `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath <t1> ... <tn>`; nessun token `-` dopo il prefisso | `['node_modules/jest/bin/jest.js', '--runInBand', '--runTestsByPath', ...tests]` | esecuzione + `'--coverage', '--coverageReporters=lcovonly', '--coverageDirectory=coverage', ...sources.map(s => '--collectCoverageFrom=' + s)` |

Prerequisiti, messaggi esatti (exit 2 da ub-quality; motivo del rifiuto da check):

```
Node <v> non esegue TypeScript: serve Node >= 22.6
node --test non esegue .tsx: usa vitest o jest
vitest non trovato: manca node_modules/vitest/vitest.mjs nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)
copertura vitest non disponibile: serve @vitest/coverage-v8 o @vitest/coverage-istanbul nel progetto (Caronte non installa dipendenze)
jest non trovato: manca node_modules/jest/bin/jest.js nel progetto; installalo come dipendenza di sviluppo (Caronte non installa dipendenze)
```

- `tsFlags`: solo runner node, quando un test o un sorgente è .ts, .mts, .cts; da `nodeTypeScriptFlags` di delivery.cjs, caricato solo in quel caso. Non entra mai nel testCommand.
- La trasformazione TypeScript di jest non si controlla: se manca, jest fallisce e vale il messaggio di oggi sulla copertura.
- `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` resta per tutti. Mai `node_modules/.bin` né npx.
- Windows: `path.join` per cercare i prerequisiti, `/` nel testCommand, righe `SF:` normalizzate.

## 3. Ricevuta

`runners.cjs`:

- `parseTestCommand(cmd) -> {runner, tests} | null`: prefisso identico token per token e almeno un test.
- `formatTestCommand(runner, tests) -> string`.
- `runArgs(runner, tests, nodeVersion) -> string[]`; `coverageArgs(runner, tests, sources, root, nodeVersion) -> string[]`.
- `missingPrereqs(root, runner, {coverage, files, nodeVersion}) -> string[]`.
- `runnerVersion(root, runner) -> string | null`: null per node, altrimenti `version` di `node_modules/<pkg>/package.json`.
- `bailCommand(runner, tests) -> string`: per node `node tools/ub-quality/bail-runner.cjs <tests>` identico a oggi; altrimenti `node tools/ub-quality/bail-runner.cjs --runner=<nome> <tests>`.

`ub-quality.cjs`: `parseTestCommand` al posto di `testFilesOf`. Se è null, exit 2 con la riga di oggi seguita da `oppure: node node_modules/vitest/vitest.mjs run <file...> | node node_modules/jest/bin/jest.js --runInBand --runTestsByPath <file...>`. Prerequisiti controllati prima della copertura. `normalizeLcov(root, text)` porta le righe `SF:` alla stessa forma per ogni runner. `testsFor` usa `bailCommand`; con `allTests` resta il testCommand canonico.

`bail-runner.cjs`: primo argomento facoltativo `--runner=<nome>`, predefinito node; un file alla volta, stop al primo fallimento. Runner sconosciuto: exit 2, `runner non registrato: <nome>`.

`quality-receipt.cjs`: `SUPPORTED` aggiunge `.mts` e `.cts`; `checkTestList`, `runTests` e `commandTests` passano dal registro; messaggio `node --test fallito (exit N)` invariato per node, `<runner> fallito (exit N)` per gli altri; prerequisito mancante = motivo di rifiuto. `fingerprint` aggiunge `runner: {name, version}` solo per vitest e jest e `FP_KEYS` comprende `runner` (verificato: `differing` confronta con JSON.stringify, due chiavi assenti risultano uguali).

Identico a oggi: ricevute `node --test` (forma, sha, comando del mutator, messaggi), `version: 2`, regole su timeouts, lines, reuse. Le ricevute scritte restano valide, tranne output .mts/.cts che prima non erano controllati.

## 4. Scelta dei test

1. File seguiti: `.js .cjs .mjs .jsx .ts .tsx .mts .cts`. Foglie: `.json .css .node`. Ogni altra estensione risolta tiene il test.
2. Specificatore relativo o assoluto: tutti i candidati esistenti, non solo il primo. Nome esatto; `.js`→`.ts`,`.tsx`; `.jsx`→`.tsx`; `.mjs`→`.mts`; `.cjs`→`.cts`; base più ogni estensione seguita e `.json`; `base/index` più ogni estensione seguita. Nessun candidato: il test si tiene.
3. Specificatore senza percorso: ignorato solo se modulo interno di Node o se il pacchetto è una cartella reale (non un link) in `<root>/node_modules`. Altrimenti il test si tiene (alias, `#imports`, pacchetti del workspace, pacchetti mancanti). tsconfig non si legge.
4. `import type` conta come arco.
5. Tengono il test: `child_process`, `worker_threads`, `require(` e `import(` dinamici, `vi.mock`, `vi.doMock`, `jest.mock`, `jest.doMock`, `requireActual`, `importActual`, file illeggibile.
6. Nessun test scelto: si usano tutti.
7. [E3] Se il runner è vitest o jest e nella radice del progetto un file `vitest.config.*`, `vite.config.*`, `jest.config.*` o la chiave `jest` di package.json contiene `alias` o `moduleNameMapper`, si tengono tutti i test: uno specificatore relativo può essere rimappato.

## 5. Percorso leggero

- `qualityReady`: `t.runner !== 'node'` diventa `!(lp.qualityRunners || ['node']).includes(t.runner)`; il messaggio di `requireQuality` elenca i runner ammessi.
- `policy.json`, `lightPath`: `"qualityRunners": ["node", "vitest", "jest"]`, `"qualityExt": [".js", ".cjs", ".mjs", ".jsx", ".ts", ".tsx", ".mts", ".cts"]`.

## 6. Tipi

- Si controllano se tra i file c'è un sorgente .ts, .tsx, .mts o .cts e nella radice c'è `tsconfig.json`: `node node_modules/typescript/bin/tsc --noEmit --pretty false -p tsconfig.json`, prima della copertura.
- tsc assente: exit 2, `controllo dei tipi impossibile: manca node_modules/typescript/bin/tsc nel progetto (Caronte non installa dipendenze)`.
- [E2] Bloccano solo gli errori nei file passati a ub-quality: exit 1, `errori di tipo nei file del piano: <n>, vedi <dir>/output/logs/tsc.log`. Gli errori in altri file non bloccano (un progetto può averne di vecchi) e si contano: `errori di tipo in altri file: <n>, vedi <log>`. Errori senza file (configurazione) o tsc che esce con un codice diverso da 0 senza righe riconosciute: bloccano, `controllo dei tipi non riuscito: vedi <log>`.
- Senza tsconfig: `tipi non controllati: tsconfig.json assente`.
- Ricevuta: `typecheck: {command, exit, errors: {plan, other}, log, logSha256}` oppure `typecheck: {skipped: "tsconfig.json assente"}`; campo assente per i soli file JavaScript. `check` valida il campo solo se c'è (sha del log, `errors.plan` uguale a 0) e non rilancia tsc.

## 7. Modelli formali

Scritti prima del codice. Comando: `node formal/gate.cjs --suite formal/suites/ts-quality.json`. `loadData(root, suite)` legge da un JSON i percorsi di properties, findings, cases, queries, expected e tlaDir; il predefinito è quello di oggi. Il gate predefinito non cambia. In CI un passo in più nello stesso lavoro `formal`.

T01, ciclo modifica, ricevuta, check (TLA+, `QualityReceipt.tla`).

- Domanda: check può accettare una ricevuta che non prova lo stato attuale dei file con il runner del suo comando?
- Variabili: `src`, `tst` in 0..1; `inst` sottoinsieme di {"vitest"} (node c'è sempre); `rcpt` = None o [s, t, r, fp]; `verdict`; `Pass`, funzione fissa scelta all'inizio (256 scelte).
- Azioni: EditSrc, EditTst, Install, Uninstall, Receipt(r), Reuse, Check. Ogni modifica azzera `verdict`.
- Invariante Safe: accettata implica s = src, t = tst, runner disponibile e `Pass[src, tst, rcpt.r]`; un Reuse conserva il runner.
- Mutanti che devono violarla: M1 check rilancia sempre con node (comportamento di main); M2 check ignora lo sha dei test; M3 runner mancante salta il rilancio e accetta; M4 l'impronta non contiene il runner.
- Raggiungibilità: una ricevuta vitest accettata esiste.
- Funzioni reali: `check`, `runTests`, `fingerprint`, `samePrintReasons`, `missingPrereqs`. Test: casi 12-15. 6 casi, 1-5 s ciascuno.

T02, scelta dei test (Z3, `queries.cjs`, combinatori importati da formal/z3/smt.cjs, tabelle da rules.cjs).

- Domanda: esiste un import che un runner può caricare e che la regola esclude?
- Variabili: `fromExt`, `kind` (REL_EXACT, REL_JS_TO_TS, REL_NOEXT, REL_INDEX, BARE_BUILTIN, BARE_INSTALLED, BARE_OTHER, DYNAMIC), `targetExt`, `dup`, `remap` ([E3]: config con alias).
- Specifica R scritta a mano nel file; `kept` generato dalle tabelle. Sicurezza: `R e non kept` unsat. Raggiungibilità: `non R e non kept` sat.
- Mutanti sat: 1 niente estensioni TS tra le seguite (il difetto di main); 2 niente mappa .js→.ts; 3 BARE_OTHER trattato come pacchetto; 4 solo il primo candidato con `dup`; 5 file non seguito trattato come foglia; 6 `remap` ignorato.
- Funzioni reali: `mayReach`, `resolveAll` (sostituisce `resolveRequire`), `selectTests`. Il test ripete la stessa enumerazione su cartelle temporanee e la confronta con la tabella del modello. 8 query, meno di 1 s ciascuna.

Grammatica del comando: niente Z3, perché tre prefissi fissi più una regola si provano per intero in Node: `tests/ub-runners-grammar.test.cjs` enumera tutti i comandi fino a 6 token su un alfabeto di 9, controlla andata e ritorno, assenza di ambiguità, rifiuti, e che l'uscita di `testCommand` di delivery.cjs per i tre runner sia riconducibile a un comando accettato.

## 8. Registro del confronto

`docs/confronto-formale.md`, una tabella per linguaggio, una riga per difetto. Colonne: `ID | Difetto | Trovato da | Quando | Visto da test | Visto da crapper | Visto da mutator | Tempo | Note`. Esito nullo: riga «nessun difetto nuovo» con il tempo. Righe iniziali: D5 (test .ts escluso a torto; lettura del codice, 26/12/2026; test no, crapper no, mutator no; riprodotto poi dal mutante 1 di T02) e D-check (check rilancia con node anche per vitest e jest; lettura, 26/12/2026; riprodotto da M1).

## 9. Casi di test

1. Test .js e test .ts che raggiungono `src/clamp.ts`: entrambi scelti.
2. Import `./clamp.js` con solo `clamp.ts`: scelto.
3. `./dir` con `dir/index.ts`; `.mjs`→`.mts`; `.cjs`→`.cts`: scelto.
4. Presenti `x.js` e `x.ts`, bersaglio `x.ts`: scelto.
5. Alias `@/clamp` e `#clamp`, pacchetto collegato con link, pacchetto mancante: tenuto. `node:fs`, `fs`, pacchetto reale: ignorati.
6. `import type`: scelto. `vi.mock`, `jest.mock`: tenuto. `.vue` esistente: tenuto. Config con `alias` o `moduleNameMapper`: tutti tenuti.
7. Test davvero estraneo: escluso. Nessuno scelto: tutti.
8. Grammatica come al punto 7; `node --test --watch a` accettato con tests [a]; `vitest ... run --coverage a` rifiutato.
9. `--receipt` con vitest finto e con jest finto in una cartella temporanea: ricevuta scritta, `SF:` normalizzato.
10. vitest, jest o plugin di copertura assenti: exit 2 e messaggio esatto.
11. Comando sconosciuto: exit 2, prima riga uguale a oggi.
12. Ricevuta `node --test` fissata prima della modifica: check la accetta; ricevuta nuova con le stesse chiavi di prima.
13. check con ricevuta vitest rilancia vitest e non node; vitest rimosso: rifiuto con il motivo.
14. Test modificato dopo la ricevuta: rifiuto.
15. `incremental` dopo un cambio di versione di vitest: rifiuto per impronta; con node nessuna chiave `runner`.
16. Output .mts senza ricevuta: rifiuto.
17. bail-runner con `--runner=vitest`, `--runner=x`, senza opzione.
18. `tsFlags` con Node 22.10 simulato in copertura, bail-runner e check; con 22.24 no; `.tsx` con node: messaggio.
19. Tipi: errore nel file del piano, errore in altro file, errore di configurazione, tsc assente, tsconfig assente, ricevuta senza campo.
20. `qualityReady` con `qualityRunners` e senza.
21. Gate senza `--suite`: 27 casi e 184 query. Con `--suite`: 6 casi, 8 query, sha uguali.
22. Casi 9, 10, 13 e 17 anche su Windows in CI.

Prova reale a mano con vitest e jest veri, fuori dal repository, riportata negli handoff.

## 10. Testi

CHANGELOG (prima sezione):

```text
## Controllo qualità per TypeScript

- La ricevuta di qualità accetta anche i test vitest e jest, oltre a `node --test`. Il registro dei runner è in `.claude/routing/runners.cjs`. Le ricevute con `node --test` restano identiche e valide.
- Corretto: con un progetto TypeScript la scelta dei test per il mutator poteva escludere il test giusto. Ora segue `.ts`, `.tsx`, `.mts` e `.cts`, gli import `.js` che indicano un `.ts` e i file `index`; quello che non si può provare tiene il test.
- Se nella radice c'è `tsconfig.json`, il `tsc` del progetto controlla i tipi. Bloccano solo gli errori nei file del piano.
- Il percorso leggero vale anche per codice TypeScript con test node, vitest o jest.
- Modelli in `formal/ts-quality/` (TLA+ per il ciclo della ricevuta, Z3 per la scelta dei test), con `node formal/gate.cjs --suite formal/suites/ts-quality.json`. `docs/confronto-formale.md` riporta che cosa hanno trovato TLA+ e Z3 rispetto a test, crapper e mutator.
- Limiti: vitest, jest, il plugin di copertura e typescript sono dipendenze del progetto; Caronte non li installa e si ferma con un messaggio se mancano. `node --test` non esegue `.tsx`.

```

ub-mode SKILL.md (aggiunta alla voce sulla ricevuta):

```text
`--receipt` accetta tre forme di `--test-command`: `node --test <file...>`, `node node_modules/vitest/vitest.mjs run <file...>`, `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath <file...>`. Non usare `node_modules/.bin` né npx. vitest, jest, il plugin di copertura e typescript sono dipendenze del progetto: se mancano la ricevuta si ferma con un messaggio.
```

CONSEGNA.md (percorso leggero):

```text
La ricevuta di qualità richiede test con runner in `lightPath.qualityRunners` (node, vitest, jest) e codice con estensione in `lightPath.qualityExt` (.js .cjs .mjs .jsx .ts .tsx .mts .cts).
```

GUIDA.md (sezione qualità):

```text
TypeScript: con `node --test` serve Node 22.6 o successivo e i file `.tsx` non sono eseguibili. Con vitest o jest usa il comando esatto della skill ub-mode. Se c'è `tsconfig.json` la ricevuta controlla anche i tipi con il `tsc` del progetto.
```

docs/decisioni/`controllo-qualita-typescript-registro-runner.md`: id `dec-20261226-qualita-typescript`; decisione: registro dei runner condiviso (node, vitest, jest), scelta dei test prudente, tipi con il tsc del progetto bloccanti solo nei file del piano, modelli in una suite propria, Python e Java come nuove voci; motivo (documentato): vedi questo file; sourceRef: questo file.

## 11. Fasi

1. 01_modelli: `.claude/routing/rules.cjs`, `formal/gate.cjs`, `formal/ts-quality/**`, `formal/suites/ts-quality.json`, `tests/formal-ts-quality.test.cjs`, `docs/confronto-formale.md`. Gate predefinito invariato; suite con modelli che reggono e mutanti violati. I test citati dalle proprietà non esistono ancora: risultano «non verificata», exit 0 senza `--strict`.
2. 02_runner: `.claude/routing/runners.cjs`, `tools/ub-quality/bail-runner.cjs`, `tests/ub-runners.test.cjs`, `tests/ub-runners-grammar.test.cjs`. Casi 8, 17, 18.
3. 03_ub_quality: `tools/ub-quality/ub-quality.cjs`, `tests/ub-quality-select-ts.test.cjs`, `tests/ub-quality.test.cjs`. Casi 1-7, 9-11, 19. T02 verificata.
4. 04_ricevuta: `.claude/routing/quality-receipt.cjs`, `tests/quality-receipt-runners.test.cjs`. Casi 12-16. T01 verificata.
5. 05_integrazione: `light-path.cjs`, `policy.json`, `tests/light-path.test.cjs`, `.github/workflows/tests.yml`, testi del punto 10, `previous-files.json`, registro del confronto chiuso con i tempi. Caso 20. Prova reale con vitest e jest dall'inizio alla fine.

## 12. Correzioni finali (prevalgono sul testo sopra)

Seconda risposta di decisione-opus, che ha riletto gli emendamenti.

- C1 (E1). `bail-runner.cjs` carica il registro con `require(path.join(__dirname, '../../.claude/routing/runners.cjs'))` dentro un try. Se il modulo manca (copia senza `.claude`), con runner node e soli file JavaScript esegue `['--test', file]` come oggi; altrimenti exit 2, `registro dei runner non trovato: <percorso>`. Per ogni file esegue `runArgs(runner, [file], process.versions.node)`; per node con soli file JavaScript l'array resta `['--test', file]`. "Identico a oggi" vale per la stringa di `bailCommand`. Il caso 17 gira anche da una copia con link simbolici e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- C2 (E2). Comando: `node node_modules/typescript/bin/tsc --noEmit --pretty false --listFiles -p tsconfig.json`. File del piano = sorgenti passati a ub-quality più i test del testCommand, percorsi normalizzati rispetto alla radice (`/`, senza `./`). Un file del piano .ts, .tsx, .mts o .cts assente da `--listFiles`: exit 1, `controllo dei tipi non riuscito: <file> fuori da tsconfig.json`. Errori nei file del piano: exit 1, `errori di tipo nei file del piano: <n>, vedi <dir>/output/logs/tsc.log`. Errori in altri file: non bloccano, `errori di tipo in altri file: <n>, vedi <log>`. Errori senza file o uscita diversa da 0 senza righe riconosciute: exit 1, `controllo dei tipi non riuscito: vedi <log>`. Caso 19: anche «test .ts del piano con errore: blocca» e «file del piano fuori da tsconfig: blocca».
- C3 (E3, punto 4.7). Se il runner è vitest o jest e nella radice esiste `vitest.config.*`, `vite.config.*`, `vitest.workspace.*`, `jest.config.*` o la chiave `jest` di package.json, e il testo di uno di essi contiene `alias`, `moduleNameMapper`, `resolver`, `resolveId`, `preset`, oppure un `import`/`require` di uno specificatore relativo, si tengono tutti i test. Ricerca testuale, il config non si esegue. Con runner node imposta la stessa condizione un token `--import=`, `--require=`, `-r=`, `--loader=`, `--experimental-loader=`.
- C4 (punto 2). `parseTestCommand` restituisce null se `--import`, `--require`, `-r`, `--loader` o `--experimental-loader` compare senza `=` (il valore verrebbe letto come test). Al punto 4.5 si aggiunge `mock.module(`. Casi 6 e 8: un caso per ciascuna forma.
- C5. Gli hash precedenti dei file distribuiti si aggiungono al gruppo `sidebarHashes` già presente in `previous-files.json`, mai a un gruppo nuovo. Test: installare sopra la versione precedente non dà `Conflitto, file personalizzato`.
- C6 (punto 3). «Identico a oggi» vale per i soli file JavaScript; con sorgenti TypeScript si aggiunge `typecheck`. Caso 12 con soli `.js`; caso 12b con `.ts` e `tsconfig.json`: chiavi di prima più `typecheck`.
- C7 (punto 11). Il caso 18 si divide: fase 02 `runArgs`, `coverageArgs` e bail-runner; fase 03 copertura; fase 04 check.
- C8 (punto 4.3). Nome del pacchetto = primo segmento, o i primi due se inizia con `@`; si controlla con `lstat` su `node_modules/<nome>`. Caso 5: anche un pacchetto `@scope/x` reale (ignorato) e uno collegato con link (tenuto).
- C9 (T02). Variabili: `kind`, `specExt` (estensione dello specificatore, anche vuota), `targetExt`, `dup`, `remap` (booleana globale, indipendente da `kind`). Formula:

```
REL  = kind in {REL_EXACT, REL_JS_TO_TS, REL_NOEXT, REL_INDEX}
cand = (kind = REL_EXACT and targetExt = specExt)
     or (kind = REL_JS_TO_TS and targetExt in MAP[specExt])
     or (kind in {REL_NOEXT, REL_INDEX} and targetExt in FOLLOWED + {.json})
kept = remap
     or kind in {DYNAMIC, BARE_OTHER}
     or (REL and not cand)
     or (REL and cand and targetExt not in LEAVES)
```

`dup` non compare in `kept`; il mutante 4 lo introduce. In R `remap and REL` implica che il runner può caricare qualunque file. 8 query: 1 sicurezza, 1 raggiungibilità, 6 mutanti.
- C10 (coordinatore, estensione della stessa regola prudente dei punti 4.5 e C3, trovata scrivendo la fase 03). `import.meta.glob` di vite carica file senza un import leggibile: entra in OPAQUE. `setupFiles` (anche `setupFilesAfterEnv`) e `globalSetup` caricano file che il test non nomina: entrano in REMAP_WORDS. `vitest.workspace.*` tiene tutti i test già per la sola presenza; `projects` entra in REMAP_WORDS.
- C11 (coordinatore, buco del punto 5 trovato scrivendo la fase 05). Se il percorso leggero ammette vitest e jest ma la chiusura legge solo i test node, il debito non si chiude mai. Quindi: `planTests` (quality-receipt.cjs) e `nodeTests` (light-path.cjs, che diventa `receiptTests`) prendono i test di ogni runner del registro (`RUNNER_NAMES`); `qualityReady` nega un piano con runner diversi tra loro (`runner diversi nello stesso piano: <a>, <b>`), perché la ricevuta ha un solo testCommand; `planTests` fa lo stesso controllo con un errore. Senza test ammessi il messaggio è `nessun test con ricevuta di qualità nel piano`.
- C12 (coordinatore, trovato dai test di `tests/policy.test.cjs`). I valori predefiniti di `lightPath` stanno anche in `LIGHT_DEFAULTS` di `.claude/routing/policy.cjs`: vanno tenuti uguali a `policy.json` (`qualityRunners` e `qualityExt`), con l'hash precedente in `previous-files.json`. `tests/policy.test.cjs` e il messaggio in `tests/quality-receipt.test.cjs` si aggiornano alla regola nuova, anche se non erano nell'elenco dei file del punto 1.
