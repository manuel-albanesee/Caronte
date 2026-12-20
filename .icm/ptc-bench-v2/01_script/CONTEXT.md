# 01_script: ptc-bench schema 2, validità del costo e test

## Obiettivo

Aggiornare `tools/ptc-bench/ptc-bench.cjs` e `tests/ptc-bench.test.cjs` in modo che implementino esattamente `../input/protocollo-misura.md`, compresa la nuova regola di validità del costo (`validCost`), i verdetti con accuratezza, la semantica di `--reps` come sessioni concluse e il flag `--acceptance`. Il benchmark misura in token reali, in una sessione vera, se la PTC locale fa risparmiare rispetto a Read/Grep/Glob/Bash e trova il k di pareggio.

## Fatti

### Stato di partenza
- Lo script e il test esistono e non sono tracciati. Implementano già lo schema 2 (fixture, prompt, riscaldamento, ABAB, resume, report) ma con la regola di conformità precedente:
  - ON conforme solo con >= 1 `ptc_run` e al massimo 1 tra Read, Grep, Glob, Bash;
  - `executeCell` esce con 1 se i run validi sono meno di `--reps`;
  - il verdetto usa la soglia ceil(0.8·n) di run ON sotto la mediana OFF;
  - `--acceptance` non esiste.
- `.icm/ptc-bench/` non va toccato.

### Evidenza che motiva la nuova regola (accettazione k5, Sonnet)
- In `claude -p` i tool MCP sono differiti: il modello chiama prima `ToolSearch`, poi `mcp__ptc__ptc_run`.
- OFF valido: Bash 2, Grep 2, 5 turni, `modelEquivalent` ≈ 40485.
- ON: ToolSearch, `ptc_run` con errori `E_TOOL`/`E_REF` (`each` su un output non-lista, ref a `f.matches`), poi strumenti base. Risposta ON sbagliata in entrambi i run.
- Con la regola precedente tutti i run ON erano invalidi: si misurava l'aderenza al prompt, non il costo reale della PTC. La regola nuova (decisa da decisione-opus) separa conformità (il braccio ha usato la PTC), correttezza e costo.

### Riuso
- Dalla versione attuale si riusano: progetto temporaneo, installazione, reset git, spawn, override `PTC_BENCH_CLAUDE`, guardia init, `parseStream`, `median`, `tableMd`, scrittura atomica, fixture, prompt, `planSchedule`, `mergeResume`, `mannWhitneyP`, report con marcatori.

### Riferimenti tecnici
- ptc-local (`../../../tools/ptc-local/ptc-local.cjs`) espone `validatePlan`, `executePlan`, `runPlan`, `applyOp`, `hashOf` e `TOOLS`. I codici di errore hanno forma `E_[A-Z_]+`.
- Limiti di ptc-local: maxCalls 1..200, deadlineMs 100..30000, maxOutputBytes 256..65536 (predefinito 16384), MAX_LIST 1000, MAX_STEPS 50.
- `ricerca-haiku` ha gli strumenti Glob, Grep, Read, `mcp__ptc__ptc_run` e `mcp__ptc__ptc_validate`, con modello haiku: serve alla cella overhead-delega.

## Input

- `../input/protocollo-misura.md` (specifica vincolante; §1 uscite, §2 `--reps`/`--max-attempts`/`--acceptance`, §5 conformità e `validCost`, §7 campi, summary e verdetto, §8 report)
- `../../../tools/ptc-bench/ptc-bench.cjs`, `../../../tests/ptc-bench.test.cjs` (versione attuale da aggiornare)
- `../../../tools/ptc-local/token-usage.cjs`, `../../../tools/ptc-local/ptc-local.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`
- `../../../.claude/agents/ricerca-haiku.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Applicare ub-mode, con test prima del codice. Ogni funzione deve avere complessità <= 9.
2. Esportare almeno:
   - `main`, `parseBenchArgs`, `parseReportArgs`;
   - `fixtureFor(k)`, `expectedAnswer(k)`, `promptFor(cell, arm)`;
   - `parseStream`, `countTools`, `ptcStats` (`ptcCalls`, `ptcErrors`, `toolSearch`, `baseTools`, `soloPtc`), `conformance`, `validCost` (con `reason` nell'ordine del protocollo), `modelEquivalent`, `inputEquivalent`, `answerOk`;
   - `planSchedule`, `mergeResume` (orologio iniettato);
   - `summarize` (campi del summary del §7), `costPerCorrect`, `accuracyInferior(cOn, nOn, cOff, nOff)`, `mannWhitneyP`, `verdict`, `breakEven`, `acceptanceOutcome`, `buildReport`, `tableMd`, `median`, `CELLS`.
3. Regole da implementare (dettaglio nel protocollo):
   - **Conformità**: ON k con >= 1 `mcp__ptc__ptc_run` (riuscito o fallito; strumenti base, ToolSearch ed errori ammessi); OFF con 0 `mcp__ptc__*`; Agent/Task in cella k danno `conforme:false` con `reason:"delega"`, Write/Edit/NotebookEdit danno `reason:"scrittura"`; overhead 0 tool_use; overhead-delega regola on/off su `subToolUses` o `conforme:null` + `conformanceVerifiable:false`; on-free sempre conforme con `ptcAdopted`.
   - **`validCost`** = conforme non false && `answerOk` && `modelEquivalent > 0` && nessun motivo di esecuzione. `reason` in ordine: esecuzione, `usage`, `delega`, `scrittura`, `non-conforme`, `risposta`.
   - **`ptcErrors`**: tool_result di `ptc_run` con `is_error:true` oppure testo che corrisponde a `/\bE_[A-Z_]+\b/`.
   - **Summary**: `nAttempts`, `nConformi`, `nonConformi`, `nCorrect`, `nValid`, `median`/`min`/`max` sui validCost, `accuracy`, `adoption`, `costPerCorrect`, `ptcErrorsMean`, `medianSoloPtc`/`nSoloPtc` (ON).
   - **Verdetto**, in ordine: `insufficiente` (< 3 validCost in un braccio), `accuratezza-inferiore` (`cOff*nOn - cOn*nOff > nOff`), `risparmio` (mediana ON <= 0.90 × OFF e `costPerCorrect` ON < OFF), `nessun-risparmio`. Il verdetto non cambia l'uscita.
   - **`breakEven`**: primo k crescente con `risparmio` tale che nessun k maggiore abbia `accuratezza-inferiore`; celle `insufficiente` saltate; altrimenti `null`.
   - **Sessioni e uscite**: `--reps` = sessioni concluse non di riscaldamento per braccio (comprese le ereditate); si ritenta solo dopo un fallimento di esecuzione; uscita 0 a sessioni raggiunte anche con validCost < 3; uscita 1 `INCOMPLETO` solo per tentativi esauriti da fallimenti di esecuzione, deadline o guardia; 2 per errore d'uso.
   - **`--acceptance`** (nuovo, usato dal verify di 02_accettazione): ammesso solo con cella `k*`, `--arms on,off`, `--warmup 0`, `--reps 1`, altrimenti uscita 2. Esegue `--reps` sessioni concluse per braccio, scrive sempre `results.json` e `table.md` con `acceptance:{ok, reasons}`. Uscita 0 se OFF ha almeno un run con `answerOk` e 0 `mcp__ptc__*` e ON ha almeno un run con `ptcCalls >= 1` (risposta ON anche sbagliata). Altrimenti uscita 1 con `ACCETTAZIONE FALLITA: <motivo>` su stderr, oppure `INCOMPLETO` per deadline o guardia.
   - **Report**: colonne e formattazione del §8 (token interi, `n/d` per null, `ptcErrors` con 2 decimali), riga `breakEven`, nota `costUsd con abbonamento = equivalente a listino, non addebito`.
4. In `tests/ptc-bench.test.cjs`, con claude finto (`PTC_BENCH_CLAUDE` su `.cjs` che emette stream-json scritti dal test), sostituire i vecchi test di conformità e verdetto e coprire almeno:
   - **Stream ON reale**: ToolSearch, 2 `ptc_run` in errore (`is_error:true` e testo `E_REF`), 1 `ptc_run` riuscito, 1 Bash, risposta corretta: `validCost:true`, `ptcErrors:2`, `soloPtc:false`, `toolSearch:1`.
   - Stesso stream con risposta sbagliata: `validCost:false`, `reason:"risposta"`, accuratezza ON ridotta nel summary.
   - ON corretto senza `ptc_run`: `conforme:false`, `reason:"non-conforme"`.
   - ON con `ptc_run` e Bash: valido.
   - OFF con `mcp__ptc__*`: non conforme. Agent in cella k: `reason:"delega"`. Write: `reason:"scrittura"`. Ordine dei reason (es. `usage` prima di `risposta`).
   - Overhead con un tool: non conforme. Overhead-delega con e senza `subToolUses`. On-free con `ptcAdopted` vero e falso.
   - **Summary**: `costPerCorrect` (somma dei conformi / corrette; `null` con 0 corrette), `adoption`, `accuracy`, `ptcErrorsMean`, `medianSoloPtc`/`nSoloPtc`.
   - **Verdetto**: `accuratezza-inferiore` con ON 3/5 contro OFF 5/5; caso limite ON 4/5 contro 5/5 non inferiore; `risparmio` (mediana e costPerCorrect); `nessun-risparmio` quando la mediana scende ma `costPerCorrect` no; `insufficiente`.
   - **`breakEven`**: positivo; `null` se un k maggiore ha `accuratezza-inferiore`; salto delle celle insufficienti.
   - **Sessioni**: `--reps` come sessioni concluse, con uscita 0, validCost < 3 e verdetto `insufficiente`; uscita 1 `INCOMPLETO` solo per fallimenti di esecuzione ripetuti, deadline o guardia; `results.json` sempre scritto.
   - **`--acceptance`**: uscita 0 con ON sbagliato ma con `ptc_run`; uscita 1 con ON senza `ptc_run`; uscita 1 con OFF non valido; uscita 2 con argomenti non ammessi (cella overhead, `--reps 2`, `--warmup 1`, arms diversi); `acceptance` presente in `results.json`.
   - Restano i test esistenti su fixture, prompt, k50, conteggio per `parent_tool_use_id`, `modelEquivalent` con 2 modelli, riscaldamento e `--warmup 0`, ABAB, `--resume-from`, regola dei 300 s, arms, Mann-Whitney 2/252, report deterministico e idempotente con celle duplicate e nota `costUsd`, guardia init.
5. Test compatibili con root contenenti symlink (requisito del mutator): fixture in directory temporanee, `cpSync` con `dereference:true`, nessuna lettura di file reali tramite runner PTC fuori dalle directory temporanee.
6. Nessuna chiamata a claude reale nei test.
7. Scrivere `output/ptc-bench-002/handoff.md` con: log delle azioni e dei motivi (Keep a Log), funzioni esportate, scostamenti dal protocollo motivati, test mirati eseguiti con esito.

## Output

- `../../../tools/ptc-bench/ptc-bench.cjs`
- `../../../tests/ptc-bench.test.cjs`
- `output/ptc-bench-002/handoff.md`

## Verifica

`node --test --test-concurrency=1 tests/ptc-bench.test.cjs` dalla root: tutti i test passano (timeout 300000 ms).

Dopo la consegna l'orchestratore esegue crapper e il mutator sui soli `ptc-bench.cjs`, con questo comando di test.
