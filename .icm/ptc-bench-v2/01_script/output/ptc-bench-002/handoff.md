# Handoff 01_script ptc-bench-002

## Keep a Log
- Riscritto `tools/ptc-bench/ptc-bench.cjs` a schema 2 (bracci on/off/on-free, celle overhead, overhead-delega, k1..k50, warm-up per segmento, ABAB alternato, --reps/--max-attempts/--resume-from, regola 300 s con clock iniettabile, exit 0/1/2, guard init fail-fast, conformita per braccio e cella, modelEquivalent con output, Mann-Whitney esatto bilaterale, verdetto, breakEven, blocco report, scrittura atomica). Motivo: contratto 01_script e protocollo-misura.
- Riscritto `tests/ptc-bench.test.cjs`: claude finto via PTC_BENCH_CLAUDE (.cjs in directory temporanea), mai il claude reale; ogni integrazione verifica che la tmp root sia vuota.
- Refactor complessita: estratti applyInit, arrOr, usageOne, guardReason; alias `o` in makeCtx.
- Fix risposta attesa: expectedAnswer senza prefisso "# " (stripHash); answerOk lo tollera.
- Adeguamento alla regola v2 (protocollo-misura §5-§8): vedi sezione finale.

## Funzioni esportate
main, parseBenchArgs, parseReportArgs, fixtureFor, expectedAnswer, promptFor, parseStream, countTools, conformance, modelEquivalent, inputEquivalent, answerOk, planSchedule, mergeResume, summarize, mannWhitneyP, verdict, breakEven, buildReport, replaceBlock, tableMd, median, spawnPlan, invalidReason, checkGuard, CELLS, ptcStats, validCost, costPerCorrect, accuracyInferior, acceptanceOutcome.

## Deviazioni e rischi
- Complessita ciclomatica (<= 9) non misurata dal worker; da verificare con crapper.
- Mutator non eseguito (spetta all'orchestratore).
- `basePrompt` in `promptFor` contiene un `.replace` ininfluente (da ripulire).
- `.icm/ptc-bench/` non toccato; benchmark reale non lanciato.
- Il check di consegna ha restituito ok true (ricevuta `.git/claude-routing-work/882854a5-c4fa-4d01-832e-de4d7228116f/test.json`); ha riportato `unchanged: true`, da leggere dall'orchestratore.

## Regola di validita v2
- Conformita: ON valido con almeno 1 `mcp__ptc__ptc_run` (base tools, ToolSearch ed errori ammessi); OFF con 0 `mcp__ptc__*`; on-free sempre conforme con `ptcAdopted`; overhead 0 tool_use; overhead-delega almeno un Agent/Task con regola on/off su `subToolUses` (vuoto: `conforme:null`). Celle k: Agent/Task danno reason `delega`, Write/Edit/NotebookEdit reason `scrittura`.
- Ordine del reason: esecuzione (timeout, exit-N, senza-risultato, errore), usage, delega, scrittura, non-conforme, risposta; `null` se valido. `validCost` = reason null, conforme non false, answerOk true, modelEquivalent > 0.
- Summary per braccio: nAttempts, nConformi, nonConformi, nCorrect, nValid, median/min/max, accuracy, adoption, costPerCorrect, ptcErrorsMean; ON anche medianSoloPtc/nSoloPtc; on-free adopted.
- Verdetto: insufficiente (<3 nValid) > accuratezza-inferiore > risparmio (mediana ON <= 0.90 OFF e costPerCorrect ON < OFF) > nessun-risparmio. breakEven: primo k con risparmio senza accuratezza-inferiore nei k maggiori, celle insufficienti saltate, altrimenti null.
- Sessioni: --reps = sessioni concluse non di warm-up; ritenta solo dopo fallimento di esecuzione; uscita 0 a sessioni raggiunte, 1 INCOMPLETO per tentativi esauriti, 2 uso errato. Una risposta errata conclude la sessione (uscita 0).
- `--acceptance`: solo con cella k*, `--arms on,off`, `--warmup 0`, `--reps 1` (altrimenti uscita 2); scrive `acceptance:{ok,reasons}` (on-senza-ptc, off-non-valido); uscita 1 con `ACCETTAZIONE FALLITA`.
- Report §8: colonne della curva k con mediane, delta%, costPerCorrect, accuratezza, adozione, ptcErrors, soloPtc, p, verdetto; riga `breakEven`; nota costUsd; riga `acceptance` nell'header di table.md.
- Test vecchi sulla regola "Read+Grep+Glob+Bash <= 1" sostituiti; aggiunti test per ptcStats, validCost, acceptanceOutcome, verdict, breakEven, fallimento di esecuzione (INCOMPLETO) e `--acceptance`.

## Fix answerOk prosa
- `answerOk` estrae solo le righe `doc-NN.md |` e `TOTALE:` (nuova `answerLines`, normalizzazione `# ` invariata) e le confronta con l'attesa; la prosa e ignorata. Piu righe `TOTALE:` rifiutano la risposta. Motivo: sessione OFF k1 scartata per frase introduttiva.
- Test aggiunto: prosa con pipe e TOTALE accettata; riga mancante/in piu, ordine, totale doppio rifiutati. Exports invariati; mutator non eseguito (orchestratore).
