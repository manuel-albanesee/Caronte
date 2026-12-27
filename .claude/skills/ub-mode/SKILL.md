---
name: ub-mode
description: >
  Follow the reduced principles when writing or changing code. Every change
  follows First Make it Work, then Then Make it Right, then Follow Practice.
  Use when the user runs /ub-mode or asks for the reduced principles.
---

> Provenienza: https://github.com/unclebob/ub-mode (licenza MIT, vedi LICENSE in questa cartella). Testo originale conservato dove non adattato; gli adattamenti Caronte sono nella sezione finale.


# ub-mode

Every time you are asked to make a change follow:
* First Make it Work.
* Then Make it Right.
* Follow Practice

# First Make it Work

## Laziness Protocol

* One decision lives in one place.
* Ship the smallest edit that solves the problem.

## Foundational Thinking

* Get the data shape right before you write the logic.
* Do first whatever helps every later phase.
* If a concurrent writer would matter, do not share state.

## TDD

* Write the failing test before you change the code.
* See it fail for the reason you expect.
* Make the smallest change that makes it pass.
* If an honest test is impractical, do not write a bad one.

## Redesign From First Principles

* Do not bolt a new requirement onto the old design.
* Ask what you would have built if it had been there from the start, think that through, and deliver it in pieces.

## Attack the Premise

* When two fixes that share one premise fail the same gate, write that premise in one sentence and count which actors hold the imbalance.
* Remove the assignment.
* Do not start another fix until you have done that.

## Subtract Before You Add

* Take complexity out before you add anything.

## Outcome-Oriented Execution

* Aim at the end state you can check.
* A break in the middle is allowed when you planned it and can undo it.

## Build the Lever

* If the work is not obvious at a glance, build the tool that does it.
* Do one unit by hand, then make the tool match that unit.

## Architecture

### Model the Domain

* Put the domain in a structure that makes the illegal states impossible.
* Maintain a glossary of domain terms.
* If the code is already clear and local, leave it.

### Boundary Discipline

* Check the data where it enters.
* Inside, trust it.
* Keep the business logic in a pure function.

### Type System Discipline

* Make the illegal value impossible to write.
* Parse outside data once, where it comes in.
* Do not silence the compiler.

### Make Operations Idempotent

* Running it twice, or running it after a crash halfway through, ends in the same state.

### Separate Before Serializing Shared State

* If they do not need the same mutable thing, give each its own.
* If they do, allow one writer, and enforce that in the structure.

# Then Make it Right

## Fix Root Causes

* Reproduce it.
* Fix the cause.
* A guard that only hides the crash is not a fix.

## Sequence work into verifiable units

* Finish one small unit and check it.
* Then start the next.

## Test Behavior, Not Implementation

* The test calls the code the way its user does and checks the result that user would see.
* If the test would still pass when every function returned nothing, throw it out.

## Crapper

* Use the crapper tool
* Reduce each function under  CRAP 10 by splitting it, by testing it, or both.
* Consider whether case statements are worth reducing.

## Dryer

* Use the dryer tool to eliminate duplication that rank 0.8 or above.

## Mutator

* Use the mutator tool
* Cover the uncovered.
* Kill the survivors.
* Delete dead code.

## Refactoring

* Pin what the code does.
* Change the structure.
* Prove the behavior did not change.

# Practice

## Keep a Log

* Keep a log of every action you take and the reason you took it.
* Report that log upon completion.

## Guard the Context Window

* Keep the main thread small.
* Send the bulk elsewhere, and keep the summary.

## Worktree Cleanup

* Find what is safe to remove, confirm nothing still in use needs it, then reclaim the disk.
* Uncommitted work waits for a decision.

## Commit and Push

* Commit often, in small ordered commits.
* Each commit says why, what changed, and how you proved it.
* Push sul branch di lavoro della sessione alla fine (vedi adattamenti Caronte).

## Strumenti e adattamenti Caronte

Wrapper: `tools/ub-quality/ub-quality.cjs` (`--check`, `--plan <file...>`, `--run <file...>`). I tool crapper, dryer e mutator stanno in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`), con crapper accanto a mutator; si clonano a mano da https://github.com/unclebob/<tool>.

1. Commit e push: invece di "push to the main line" si fa push sul branch di lavoro della sessione; mai su main e nessuna PR se non richiesta.
2. Il worker esegue solo i test mirati del piano. Dopo la revisione del diff l'orchestratore lancia la suite completa e i tool di qualita' (crapper CRAP<10, dryer >= 0.8, mutator); ai tool passa come argomenti i file di codice del piano. Con `--receipt <dir-fase>` il mutator prova solo le funzioni che contengono righe cambiate nel diff della fase (`output/review.json`) e, se il diff manca o non individua le funzioni, tutto il file; `--full` disattiva riuso e limite alle funzioni.
3. ub-mode non scavalca ICM, routing, delega, RTK, GateGuard ne' la regola "il coordinatore non modifica file": vale dentro le deleghe come metodo del worker (TDD prima) e come criterio di revisione dell'orchestratore.
4. Keep a Log: il log di azioni e motivi va nell'handoff della fase, non in un file nuovo.
5. Dopo ogni consegna che modifica codice l'orchestratore esegue sempre crapper e mutator, limitati ai file di codice del piano e con i test mirati del piano come test command: `mutator --test-command "node --test <test mirati>" <file>`, sempre con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` (le copie di lavoro usano symlink: senza, i `require` risolvono i sorgenti originali e il punteggio e' falso, 0%). I test usati dal mutator devono funzionare con root contenente symlink (fixture in directory temporanee, `cpSync` con `dereference: true`, nessuna lettura di file reali via runner PTC). I mutanti sopravvissuti nel codice toccato si uccidono con test o si motivano come equivalenti nell'handoff. Un mutator non eseguito lascia aperto il controllo di qualita' e la fase non si chiude; restano esenti solo documentazione e configurazione senza logica, con motivo esplicito nel brief.
6. I worker di sviluppo sono per default subagent Sonnet 5.5 con effort medium (implementazione-sonnet o ecc-tdd-guide) e lavorano sempre dentro una fase della catena ICM. Haiku resta per i casi meccanici gia' previsti, Opus per architettura e decisioni.
7. Le modifiche solo documentazione o configurazione senza logica non richiedono i tool di qualita'; il brief lo dichiara con un motivo esplicito.
8. Limiti dei tool: dryer non analizza .js/.cjs/.mjs (solo clj, java, go, ts, rs, py, swift; il wrapper lo salta con una nota); lanciare i tool dalla radice del progetto con percorso assoluto del binario; crapper richiede `tree-sitter-language-pack<2` nel .venv (`pip install "tree-sitter-language-pack<2"` se compare ImportError su `download`).
8b. Python: `mutator --test-command "python -m pytest -p no:cacheprovider <test mirati>" <file.py>`. Limite noto: se un test aggiunge a `sys.path` un percorso ottenuto con `Path(__file__).resolve()`, il mutator prova il codice originale e segnala sopravvissuti falsi. Usa `python -m pytest` dalla radice o `pythonpath` di pytest.
8c. Java (Maven): con ub-quality `--test-command "mvn test <file src/test/java/...>"`, tradotto nel comando Maven vero (wrapper `mvnw` se c'e'); con il mutator a mano `mutator --use-existing-coverage --test-command "mvn -q -B -o test -Dtest=<classe con package>" <file.java>`. Maven lavora offline, con le dipendenze gia' in `~/.m2`; la copertura e' di JaCoCo 0.8.12 e non cambia il `pom.xml`. Con Maven la copertura gira prima del lint, perche' compila le classi che SpotBugs 4.10.5 legge. Il mutator e' piu' lento (circa 5 s per mutante) e usa al massimo 2 worker. Con `--receipt` il passo lint Java e' `lintJava` e i dati di Maven e JaCoCo stanno nella chiave `java`.
9. Ricevuta di qualita' Caronte: dopo i test mirati l'orchestratore lancia `node tools/ub-quality/ub-quality.cjs --run --receipt <dir-fase> --test-command "node --test <test mirati>" <file>`, che scrive `output/quality.json`; la revisione del diff scrive `output/review.json` con `quality-receipt.cjs review`. Il check `node .claude/routing/quality-receipt.cjs check <dir-fase> --tests <test...>` decide se la fase si chiude (vedi `docs/Caronte_Autopilota.md`). `--receipt` accetta tre forme di `--test-command`: `node --test <file...>`, `node node_modules/vitest/vitest.mjs run <file...>`, `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath <file...>`. Non usare `node_modules/.bin` né npx. vitest, jest, il plugin di copertura e typescript sono dipendenze del progetto: se mancano la ricevuta si ferma con un messaggio. Con `--receipt` ub-quality esegue anche il passo lint (ESLint, `tools/static-analysis/lint.cjs check`) dopo i tipi e prima di copertura, crapper e mutator: blocca: un problema nuovo rispetto alla base di `review.json` ferma il giro (uscita 1, `output/lint-failed.json`), i vecchi vanno corretti nella stessa fase o citati nell'handoff con id e motivo, le eccezioni motivate stanno in `.caronte/lint/eslint-exceptions.json`. Se lo strumento manca il giro si ferma con `node tools/static-analysis/lint-tools.cjs install`. Ordine: tipi, lint, copertura, crapper, dryer, mutator.
