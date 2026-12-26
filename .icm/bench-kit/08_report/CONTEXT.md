# 08_report — report, verdetto e documentazione

ROUTING: meccanica · profilo implementazione-haiku. Il verdetto lo calcola solo lo script: il worker non interpreta e non ritocca i numeri.

## Obiettivo
Generare il report e il verdetto per C-A, B-A e B-C dai risultati congelati, e pubblicare la sezione in `doc/14-Benchmark.md`. Questa fase è l'unico scrittore di quel file.

## Input
- protocol.json di 01, `results.json` di 07
- `tools/caronte-bench/bench.cjs`, `verdict.cjs`, `tasks.cjs`

## Procedura
1. `node tools/caronte-bench/bench.cjs report --in .icm/bench-kit/07_misura/output/bench-kit-001/results.json --protocol .icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json --out-dir .icm/bench-kit/08_report/output/bench-kit-001`
2. Scrivi l'handoff: comando eseguito, verdetti copiati da verdict.json, limiti della potenza statistica (8 coppie per C-A e B-A; 5 coppie per B-C, il cui esito è un'indicazione).

## Output
- `.icm/bench-kit/08_report/output/bench-kit-001/report.md`. Dichiara che B è una variante sperimentale non distribuita (testo letterale "variante sperimentale non distribuita", presente anche in doc-section.md). Contiene le sezioni `## Righe scartate`, `## Sessioni fallite` e `## Controllo di rumore B-C (lavori grandi)` (B-C su T5, T7, T8, dove B e C sono identici, riportato senza verdetto). Le prime due elencano tutti gli id di `results.discarded` e `results.failed` con il motivo, e le metriche riportate (anche quelle che non decidono).
- `.icm/bench-kit/08_report/output/bench-kit-001/verdict.json`: `{frozen:{protocolSha256, tasksDigest}, comparisons:{"C-A":{verdict, label, tasks, summary, reasons}, "B-A":..., "B-C":...}, noiseControl:{comparison:"B-C", tasks, summary}}`. `verdict` è tra quelli di `protocol.decisionRule.verdicts`; `tasks` è `decisionRule.taskSets[c]` (8 lavori per C-A e B-A, T1, T2, T3, T4, T6 per B-C); `label` è `indicazione` per B-C (in `decisionRule.indicative`) e `verdetto` per gli altri; `noiseControl.tasks` è `decisionRule.noiseControl.tasks` e `noiseControl` non ha la chiave `verdict`.
- `.icm/bench-kit/08_report/output/bench-kit-001/doc-section.md`:
  - inizia con `## Misura del kit (bench-kit-001)`;
  - contiene le righe `- C-A: <verdetto>`, `- B-A: <verdetto>`, `- B-C: <verdetto> (indicazione, 5 lavori leggeri)` (il verify controlla il prefisso `- B-C: <verdetto> (indicazione`), una riga con `Controllo di rumore B-C`, `Righe scartate: <n>`, `Sessioni fallite: <n>` e i primi 12 caratteri dell'hash del protocollo.
- `doc/14-Benchmark.md`: contiene doc-section.md una sola volta (CRLF normalizzati) e mantiene le sezioni esistenti, comprese `## Domanda da misurare` e `## Eval, No Prose e verifica delle misure`.
- `.icm/bench-kit/08_report/output/bench-kit-001/handoff.md`

## Verify
- `bench.cjs report --verify`.
- Asserzioni su verdict.json (compresi `label`, `tasks` e `noiseControl`), report.md (compresa la sezione del controllo di rumore), doc-section.md e doc/14 come sopra.

## Qualità
Documentazione generata, senza logica nuova: tool di qualità non applicabili.

## Arresto
Verify verde.
