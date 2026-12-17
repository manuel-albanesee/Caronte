# Handoff fase 01_grammatica (REVIEW_ID e31f0af7-9266-4669-bb7b-e6343b29395f)

## Chiavi ed errori introdotti
- Passo `values`: `{id, values}`, array non vuoto, max 200 elementi, costo 0 chiamate (non in maxCalls, nessuna riga in `calls`). E_SCHEMA se: vuoto, non array, >200, combinato con `tool`/`op`, chiavi extra.
- Op `concat`: `from` e una lista non vuota di riferimenti (unica op con `from` a lista). E_SCHEMA: lista vuota, elemento non stringa, chiavi extra, `from` stringa su concat, `from` lista su altre op. E_REF: primo segmento non visto o autoriferimento. E_TOOL a runtime: riferimento senza valore. Liste contribuiscono elementi, non-liste uno; nessuna deduplica; troncato a 1000.
- `version` resta 1; nessuna nuova chiave top-level.

## Regressione v1 (hash identici prima/dopo, runner v1 = commit 1a303fe)
Fixture in tests/ptc-local-grammar.test.cjs (FIXTURE).
- A (glob+readFile each+pick+sort): 9c6a23e060250545abca71d50a8df88d044fe1ac9f1877bc24879bf777c99d9d
- B (grep, group, sort desc, take): 0ad49a7795541db99168d87f64eaf063ae3a813bbc307bf2ef47b4f2dad22989
- C (icmStatus + pick): 7883ca4a7c376cb64b1817decfe6336a3024d0f34295bf323707ef4aea8f5c24

## Mutanti (c2)
File: tests/ptc-local-mutants.test.cjs (26 test). Il mutator NON e stato eseguito da me (compito dell'orchestratore): i conteggi sono "bersagliati dai test", non verificati.
- cmpStr/compareValues/compareBy/rank/sort/group: stabilita su parita, ordine tra tipi, mancanti per ultimi in asc e desc.
- setKey: descrittore della proprieta (pick).
- getPath: riferimenti attraverso null e scalari (messaggio, niente E_INTERNAL).
- validateLimits: min, max, max+1, non interi, stringhe, chiavi ignote.
- walkRefs, checkEach, validateStep(id), int (take 1000/1001, lines): condizioni singole.
- checkPlanShape/parsePlanText: 50/51 passi, 65536/65537 byte (anche via runPlan).
- normalizeInput/secure: messaggi esatti per vuoto, assoluto, NUL, denylist, symlink fuori root.
- fsCall, glob/globToken/globRegex, dirEntries/isRegularInside/walkFiles/matchFiles (anche MAX_WALK 20000/20001), capList (1000/1001), toolStat, toolListDir, toolGlob, toolGrep (compileRegex, maxPerFile, FILE_MAX), lineRange/toolReadFile (FILE_MAX, FILE_HARD), toolIcmStatus, asList, where, checkClock (now == deadline), renderOutput (256/257 byte, troncamento UTF-8), runStep/executePlan (step, E_INTERNAL), runPlan/finalResult/writeLogs/executeInWorker, CLI (--validate, --expect).
- Sopravvissuti giustificati come equivalenti (riga<TAB>funzione<TAB>mutazione<TAB>motivo): non ho potuto distinguerli senza eseguire il mutator. Da compilare dall'orchestratore dopo il run del mutator sui file del piano; candidati probabili: flag `done/finish` di executeInWorker (sopprimono solo una seconda risoluzione), cmpStr `0`->`1` dove il valore di parita non e osservabile.

## Contratto (c3)
docs/Caronte_PTC_Locale_Contratto.md: sezioni 2 (values, from a lista, schema), 3 (riga concat), 10 (costo 1 lettura per invocazione, anche se fallisce dopo la validazione; `calls` solo telemetria; implementazione in fase 02), 11 (solo il coordinatore invoca il runner), 12 (esempi d: stato di 2 run con values+each+icmStatus; e: concat, output [1,2,3] verificato eseguendolo). La riga 5 (intro) non e stata toccata.

## Keep a Log
- Hash v1 catturati sul runner non modificato prima di editare (per provare la retrocompatibilita).
- Test grammatica scritti prima (rossi 9/10), poi implementazione.
- `from` non stringa in concat: E_SCHEMA (non E_REF) perche e errore di forma.
- rtk non installato (exit 127): test lanciati con node diretto.
- Test mutanti: output grandi con limits maxOutputBytes 65536 o `pick` per ridurre l'output.

## Esito test mirati
`node --test tests/ptc-local-mutants.test.cjs tests/ptc-local-grammar.test.cjs tests/ptc-local.test.cjs`: tests 56, pass 56, fail 0.

## Orchestratore
- Diff letto: values/concat in validateStepKind/checkFrom/opConcat/computeStep, test di grammatica con root temporanea, contratto sezioni 2, 3, 10, 11, 12.
- Suite completa: 534 pass, 0 fail, 10 skipped; crapper: massimo 9,5 (renderOutput), validateStep sotto soglia dopo l'estrazione.
- Mutator (NODE_OPTIONS=--preserve-symlinks --preserve-symlinks-main, --mutate-all): 418 uccisi, 25 sopravvissuti su 443, punteggio 94,4% (v1: 76,2%). Obiettivo >= 90% raggiunto. Sopravvissuti restanti:
```
SURVIVED  tools/ptc-local/ptc-local.cjs:22 > -> >=
SURVIVED  tools/ptc-local/ptc-local.cjs:22 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:174 || -> &&
SURVIVED  tools/ptc-local/ptc-local.cjs:253 + -> -
SURVIVED  tools/ptc-local/ptc-local.cjs:255 1 -> 0
SURVIVED  tools/ptc-local/ptc-local.cjs:279 false -> true
SURVIVED  tools/ptc-local/ptc-local.cjs:342 > -> >=
SURVIVED  tools/ptc-local/ptc-local.cjs:344 1 -> 0
SURVIVED  tools/ptc-local/ptc-local.cjs:386 && -> ||
SURVIVED  tools/ptc-local/ptc-local.cjs:415 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:421 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:424 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:522 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:523 > -> >=
SURVIVED  tools/ptc-local/ptc-local.cjs:523 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:523 < -> <=
SURVIVED  tools/ptc-local/ptc-local.cjs:523 1 -> 0
SURVIVED  tools/ptc-local/ptc-local.cjs:525 <= -> <
SURVIVED  tools/ptc-local/ptc-local.cjs:525 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:546 && -> ||
SURVIVED  tools/ptc-local/ptc-local.cjs:629 true -> false
SURVIVED  tools/ptc-local/ptc-local.cjs:632 false -> true
SURVIVED  tools/ptc-local/ptc-local.cjs:632 0 -> 1
SURVIVED  tools/ptc-local/ptc-local.cjs:633 false -> true
SURVIVED  tools/ptc-local/ptc-local.cjs:681 true -> false
```
