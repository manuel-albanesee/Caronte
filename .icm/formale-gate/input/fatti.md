# Fatti per la PR 2 (P02: modelli TLA+ e Z3, gate formale)
Base: branch della PR 1 (che aggiunge tests/helpers/formal-lab.cjs, tests/fixtures/formal/findings.json, tests/formal-baseline-*.test.cjs). manuel: «TLA+ e Z3 sono software installabili sulla macchina quindi vanno usati»: obbligatori nel gate. Il gate verificherà anche le correzioni già unite (PR 3).

## Materiale già pronto e verificato (di manuel), in /tmp/lab/zip
- `tlc/Lifecycle.tla` (140 righe), `tlc/ApplyBoundary.tla` (63), 27 file `.cfg`, `tlc/run.py` (tabella dei casi: exit atteso e marcatore), `tlc/README.md`. 27/27 esiti attesi, circa 1 s a caso, TLC 1.7.4.
- `properties/verify_smt.py`: genera 184 query SMT-LIB (F03-F07, F09-F11: 22 sicurezza unsat, 144 mutanti sat, 17 non vacuità sat, 1 confine sat). `properties/smt-results.json` contiene per ogni query id, property, kind, expected, sha256 del testo. `properties/smt/*.smt2` (748 KB in tutto): file generati. Tutte 184/184 attese con Z3 4.13.3.
- `properties/verify_budget.py`: esplorazione finita del registro budget (F07): la portiamo nella PR 15 insieme al registro, non qui.
- Limite dichiarato: i modelli descrivono il protocollo voluto; da soli non provano il codice.
- F03-F07 e F09-F11 hanno query Z3; F01, F02, F03(scope), F06, F08 hanno casi TLC: F01 SPLIT; F02 REPLAY, SESSION, REVOKE, POLICY; F03 SCOPE; F06 FREEZE, EVIDENCE, RECOVERY, RECOVERY_ONCE, AB_*; F08 LIVE, EXPANDED_LIVE, UNFAIR, FREEZE. NONE/EXPANDED reggono tutte le invarianti di Lifecycle.

## Strumenti con impronta (scaricati e misurati ora)
- tla2tools.jar v1.7.4 https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar sha256 936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88. Richiede Java >= 11 (sul PATH o JAVA_HOME).
- Z3 4.13.3, https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/<asset>:
  - z3-4.13.3-arm64-glibc-2.34.zip sha256 5bc5fd2c501445970de3b13d5699ff601ff51d3e496cb15ce67d7ee2a4a93b03
  - z3-4.13.3-arm64-osx-13.7.zip sha256 2b2c6e23ff5488722bc93002e04c6d6f60d621af9d345f2e05a8691b40280e53
  - z3-4.13.3-arm64-win.zip sha256 4dafcf0100131426ab5a20a012ce9aa9267df091862b4986153fd2a905c83dde
  - z3-4.13.3-x64-glibc-2.35.zip sha256 32c7377026733c9d7b33c21cd77a68f50ba682367207b031a6bfd80140a8722f
  - z3-4.13.3-x64-osx-13.7.zip sha256 8d4103854c0b7a59a27ae206d5d0f0fca48b65dbbe4fd1c13eed396d75da092f
  - z3-4.13.3-x64-win.zip sha256 014e313f5aa414c48f36620a32eced705002fdc8c840ed8a1b51f186f0da0348
  Nello zip l'eseguibile è `<nome senza .zip>/bin/z3` (Windows `z3.exe`); da solo funziona (`Z3 version 4.13.3 - 64 bit`).
- Node non ha un estrattore zip: bastano directory centrale e zlib.inflateRawSync (sha256 già verificato prima di aprire). `curl` c'è su Ubuntu, macOS e Windows 10+; nel container passa dal proxy, fetch di Node no.

## Proposta del coordinatore (confermare o correggere)
- `formal/` (solo repository, non distribuito): `formal/tla/*.tla|*.cfg`, `formal/tla/cases.json` (caso, modulo, exit, marcatore, proprietà, tipo regge|mutante|raggiungibilità), `formal/z3/queries.cjs` (porting in JavaScript del generatore Python, testo identico byte per byte: verificato con gli sha256 in `formal/z3/expected.json`; niente 184 file .smt2 nel repository), `formal/properties.json` (F01-F11), `formal/gate.cjs`, `formal/README.md`.
- `tools/formal-tools/formal-tools.cjs`: `install|check|path`, strumenti in `~/.caronte/formal-tools` (o CARONTE_FORMAL_TOOLS), download con curl, sha256 obbligatorio, scrittura atomica, errore chiaro se Java manca o è vecchio, piattaforma non coperta -> errore esplicito. Verrà distribuito nella PR 19 e riusato dal planner Z3 (PR 18).
- `node formal/gate.cjs [--property F01,...] [--json <file>] [--strict]`. Per ogni proprietà tre parti: modello (casi che reggono: exit 0, marcatore, coda 0; query safety unsat, nonvacuity sat), mutanti (tutti scoperti con la violazione attesa), codice (test sul codice vero). properties.json elenca i casi T richiesti e, per ciascuno, `{file, test}` con il nome esatto del test che lo copre; un caso senza test, un test assente, saltato o fallito rende la proprietà «non verificata». Anche un difetto `aperto` nel registro findings.json la rende «non verificata».
- Esiti: exit 1 se un modello non regge, un mutante non è scoperto, un test citato fallisce o non esiste, uno strumento manca o va in timeout. Senza --strict i casi non ancora coperti e i difetti aperti sono elencati ma non fanno fallire; con --strict (PR 21) ogni proprietà deve essere verificata.
- Mai «verificata» per timeout, errore di sintassi, crash, output vuoto, z3 `unknown`.
- CI: nuovo job `formal` in .github/workflows/tests.yml (ubuntu e windows, Node 24, setup-java temurin 21, cache degli strumenti): `formal-tools install` e `gate`. I test unitari di gate e strumenti usano strumenti finti e girano nella suite normale, senza Java né rete.
- Aumento prestazioni: TLC e Z3 in parallelo limitato (CPU-1).

## Casi T per proprietà (piano di manuel)
F01: T03,T04,T18 · F02: T02,T05,T06,T20,T25,T32 · F03: T08,T09 · F04: T10,T11,T12,T30 · F05: T13 · F06: T14,T15,T16,T31 · F07: T17,T18,T29 · F08: T07,T20,T32 · F09: T01,T19,T21 · F10: T27,T28,T29,T32 · F11: T23,T24,T25,T26,T32 · T22 vale per tutte (prova completa finale).
I test della PR 1 riproducono difetti: finché il difetto è aperto non coprono il caso; quando diventa `corretto` il test knownDefect diventa copertura. Nomi: titoli `R1: ...` ecc.

## Regole del repository
- La suite CI è `node --test tests/*.test.cjs` su ubuntu e windows, Node 22 e 24. `kitAsset`/`extraAssets` di install.cjs decidono che cosa si distribuisce: verificare che `formal/` e `tools/formal-tools/` non vengano distribuiti per ora (tests/kit-extra-assets.test.cjs).
- Codice nuovo: CommonJS, nessuna dipendenza npm, funzioni piccole (crapper CRAP < 10), mutator solo sulle funzioni toccate con test mirati; i mutanti sopravvissuti si uccidono o si motivano. Quindi separare logica pura (testabile) da processi. Ogni fase con codice chiude con `quality-receipt.cjs check <dir-fase> --tests <file...>` nel verify e gli output `output/quality.json`, `output/review.json`. TEST_PATTERN esclude tests/.
- Worker implementazione-sonnet: 12 turni, al massimo 4-5 documenti ciascuno.
- La stessa fase non può modificare input di fasi precedenti.
- Precedente tooling simile: tools/ub-quality/ub-quality.cjs (strumenti in ~/.caronte/ub-tools, `--check`).
