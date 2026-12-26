# 02_lavori — otto lavori TypeScript con oracoli nascosti

ROUTING: sviluppo · profilo ecc-tdd-guide (Sonnet 5.5, effort medium). CAPABILITY: write sui soli output elencati.

## Obiettivo
Creare i lavori T1..T8 descritti in protocol.json: ognuno ha uno stato iniziale, un oracolo nascosto, test di regressione, una soluzione di riferimento e da 5 a 8 mutanti. I lavori si possono verificare offline e il loro digest è congelato.

## Input
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json` (tasks: id, size, goal, bProcedure)
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/handoff.md`
- `.icm/bench-kit/input/disegno.md` (descrizione degli otto scenari)
- `tools/ub-quality/ub-quality.cjs`, `.claude/routing/quality-receipt.cjs` (prerequisiti)

## Output (unico scrittore di ciascun file)
- `tools/caronte-bench/tasks.cjs`
- da `tools/caronte-bench/tasks/T1.json` a `T8.json`
- `tests/caronte-bench-tasks.test.cjs`
- `.icm/bench-kit/02_lavori/output/quality.json`, `review.json` (generati dagli strumenti di qualità, non a mano)
- `.icm/bench-kit/02_lavori/output/bench-kit-001/handoff.md`

## Formato dei lavori (correzione al disegno)
Le fixture TypeScript (T8 contiene di proposito CRAP>30) **non** vanno salvate come file .ts nel repository. Stanno dentro i JSON, codificate in base64 di gzip (zlib). Ci sono due motivi:
- crapper non deve misurarle;
- nessuna riga di oracolo deve comparire in chiaro nel repository (prima linea "non-in-chiaro").

Ogni JSON contiene: `id`, `size`, `bProcedure`, `start` (file del workspace), `oracle`, `regressions`, `reference`, `mutants` (5-8 patch o file sostitutivi). Tutti i campi con sorgenti sono codificati.

## API di tasks.cjs (controllata dal verify)
- `TASKS`: array con `{id, size, bProcedure, ...}`, stessi id, size e bProcedure del protocollo, nello stesso ordine. `bProcedure` è `leggera` per i lavori piccoli e medi (T1, T2, T3, T4, T6) e `catena` per i grandi (T5, T7, T8). Se un lavoro ha `goal`, coincide con quello del protocollo.
- `nodeArgs`: array di flag con cui si eseguono i test TS (Node 22.18+ fa lo strip dei tipi senza flag; se servono flag, dichiarali qui).
- `freezeDigest()`: sha256 esadecimale, stabile, calcolato su tutti i JSON dei lavori (stato, oracoli, riferimento, mutanti), in ordine fisso.
- `oracleFiles(id)`: array `[{path, content}]` decodificato. Ogni oracolo ha almeno 3 righe che contengono `assert` e sono lunghe almeno 20 caratteri dopo il trim.
- `writeWorkspace(id, dir)`: scrive solo lo stato iniziale e le regressioni visibili. Nessun nome di file corrisponde a `/oracle|oracolo|reference|riferimento|mutant/i` e nessuna riga di oracolo è presente. Il workspace di base non contiene file di configurazione di agenti (`.claude/`, `CLAUDE.md`, `CLAUDE.*.md`, `.mcp.json`, `.icm/`, `AGENTS.md`): il braccio A parte da qui e deve restare vanilla; ciò che serve a B e C lo aggiunge l'installazione del kit in 04.
- `verifyTask(id, {tmpDir})`: ritorna `{startLoads:true, startRed:true, regressionsGreenOnStart:true, referenceGreen:true, mutants:[{id, red:true}]}`, con 5-8 mutanti. Significa che l'oracolo è rosso sullo stato iniziale, verde sul riferimento e uccide ogni mutante. Usa `child_process` con `process.execPath` e `nodeArgs`, senza shell.

## Verify
1. `quality-receipt.cjs check .icm/bench-kit/02_lavori --tests tests/caronte-bench-tasks.test.cjs`.
2. Asserzioni sull'API sopra, per tutti gli 8 lavori, in una directory temporanea (comprese `bProcedure` per taglia e workspace senza file di configurazione di agenti).
3. Scansione: nessuna riga di oracolo in `tools/caronte-bench/**` o in `tests/caronte-bench*`.
4. `node --test tests/caronte-bench-tasks.test.cjs`.

## Prerequisiti (autopilota-001)
`.claude/routing/quality-receipt.cjs` e l'opzione `--receipt` di `tools/ub-quality/ub-quality.cjs` non esistono ancora: li crea il run autopilota-001, che deve chiudersi prima. Finché mancano, il gate di questa fase resta non pronto (input assente) e il verify fallisce con "prerequisito di autopilota-001 assente".

## Qualità (ub-mode, obbligatoria prima del check)
1. Worker: TDD, eseguendo solo i test mirati della fase.
2. Orchestratore: legge il diff dei file della fase, poi esegue `node .claude/routing/quality-receipt.cjs review <dir-fase> <file...>`.
3. Orchestratore: esegue `node tools/ub-quality/ub-quality.cjs --run --receipt` sui soli file di codice della fase, con i test mirati come test command, `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` per il mutator, CRAP<10 e sopravvissuti uccisi oppure motivati come equivalenti nell'handoff.
4. Il verify esegue per primo `node .claude/routing/quality-receipt.cjs check .icm/bench-kit/02_lavori --tests tests/caronte-bench-tasks.test.cjs` (CLI di autopilota-001: `check <dir-fase> --tests <file...>`, con i test mirati della fase, che devono coincidere con quelli del testCommand di quality.json) e poi le asserzioni specifiche della fase.
I test devono funzionare con root su symlink: fixture in directory temporanee e `cpSync(..., {dereference:true})`.
Requisiti CI (ubuntu e windows, Node 22 e 24): niente rete, niente sessioni Claude, percorsi con `path.join`.

Nota (risolta): il controllo statico dell'autopilota accetta un verify `node -e` che esegue `quality-receipt.cjs check` sulla directory della fase. Il verify di questa fase è un wrapper di questo tipo: invoca la ricevuta con `--tests` e poi aggiunge le asserzioni della fase.

PUNTO DA CONTROLLARE: lo strip dei tipi senza flag su Node 24 non è stato verificato localmente (in locale c'è v22.23.5). Il test deve passare in CI su Node 22 e 24.

## Arresto
Verify verde con ricevuta di qualità valida. Se un lavoro non riesce ad avere un oracolo rosso sullo stato iniziale e verde sul riferimento, la fase restituisce BLOCCATO con l'id del lavoro: lo scenario non si cambia senza tornare a 01.
