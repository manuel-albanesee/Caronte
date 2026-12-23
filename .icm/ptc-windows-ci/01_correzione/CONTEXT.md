# 01_correzione: due test rossi su windows-latest

## Obiettivo

Dopo il merge in main, la CI windows-latest (run GitHub 51201653411) ha due test rossi nuovi. Questa fase corregge entrambe le cause. Dove possibile aggiunge una regressione che si riproduce anche su Linux.

Profilo: ecc-tdd-guide (prima il test che fallisce, poi la correzione). Class: sviluppo. Nessuna dipendenza.

## Fatti

1. `tests/ptc-bench-real-cases.test.cjs`, test "oracoli R1-R5 con forma e ordine delle chiavi".
   - `writeCopy` in `tools/ptc-bench/real-cases.cjs` usa `git archive`.
   - Con `core.autocrlf=true`, che è il default di Git per Windows, `git archive` converte LF in CRLF.
   - Per questo la copia fissa non è identica byte per byte e gli oracoli divergono.
   - Su Linux lo stesso effetto si ottiene con un `GIT_CONFIG_GLOBAL` che imposta `autocrlf = true`.
2. `tests/ptc-bench-v3-live.test.cjs`, test "cleanup: root e cfg gia rimossi".
   - Lo stub in modalità `rmroot` cancella la propria cwd con `rmSync(process.cwd(), ...)`.
   - Su Windows non si può rimuovere la cartella corrente di un processo.
   - Su Linux il problema non si riproduce.

## Input

- `tools/ptc-bench/real-cases.cjs`
- `tests/ptc-bench-real-cases.test.cjs`
- `tests/ptc-bench-v3-live.test.cjs`

## Correzione

1. In `writeCopy` la chiamata diventa `git -c core.autocrlf=false -c core.eol=lf archive ...`. Le opzioni `-c` precedono `archive` negli argomenti di `execFileSync`. Il resto di `writeCopy` resta invariato, comprese le esclusioni (`.claude/skills/ptc-locale` resta esclusa).
2. In `tests/ptc-bench-real-cases.test.cjs` aggiungi un test che riproduce il caso su Linux:
   - crea un file di configurazione temporaneo con `[core] autocrlf = true`;
   - punta a quel file con `GIT_CONFIG_GLOBAL`, impostato sull'ambiente del processo Git oppure su `process.env` e ripristinato nel `finally`;
   - verifica che la copia di `writeCopy` sia identica byte per byte all'originale per un file di testo con LF.

   Il test deve fallire senza la correzione del punto 1. Usa fixture in directory temporanee e `cpSync` con `dereference: true` se copi file: i test devono funzionare anche con una root che contiene symlink, perché li usa il mutator.
3. In `tests/ptc-bench-v3-live.test.cjs`, solo nello stub in modalità `rmroot`:
   - salva la cwd;
   - esegui `process.chdir` fuori dalla cartella, per esempio su `os.tmpdir()`, prima di `rmSync`;
   - rimuovi la cartella salvata.

   Nessun'altra modifica al test né al codice di `live-v3.cjs`.
4. Fuori perimetro: altri file, altri run ICM, le cartelle `.state-*`, CLAUDE.md e la documentazione.

Test mirati per il worker:

```
node --test tests/ptc-bench-real-cases.test.cjs tests/ptc-bench-v3-live.test.cjs
```

Qualità: crapper e mutator su `tools/ptc-bench/real-cases.cjs` li esegue l'orchestratore dopo la revisione del diff. Usa `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e i test mirati sopra come test command. I mutanti sopravvissuti nel codice toccato si uccidono con test o si motivano come equivalenti nell'handoff.

## Output

- I tre file in Input, modificati.
- `.icm/ptc-windows-ci/01_correzione/output/ptc-windows-ci-001/handoff.md`, in formato Keep a Log, con:
  - la causa di ciascun test rosso (autocrlf e chdir);
  - la correzione;
  - l'esito dei test mirati, sia normale sia con `GIT_CONFIG_GLOBAL` e autocrlf=true;
  - l'esito di crapper e mutator, oppure "in attesa dell'orchestratore";
  - la nota che l'esito su Windows si vede solo nella CI.

## Verify

Lo script fallisce se una di queste condizioni non vale:

- nei 200 caratteri prima di `'archive'` in `real-cases.cjs` compaiono `core.autocrlf=false` e `core.eol=lf`;
- il test di real-cases contiene `GIT_CONFIG_GLOBAL` e `autocrlf = true`;
- nello stub `rmroot` del test live, `process.chdir(` precede `rmSync(`;
- i due file di test passano con l'ambiente normale;
- i due file di test passano anche con `GIT_CONFIG_GLOBAL` che punta a un file temporaneo con `autocrlf = true` e un'identità Git fittizia; il file viene rimosso alla fine;
- l'handoff esiste e cita causa, correzione, mutator, autocrlf, chdir, Windows e CI.
