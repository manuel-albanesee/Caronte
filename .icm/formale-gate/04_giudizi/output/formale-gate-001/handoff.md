# Handoff 04_giudizi

Azioni e motivi:
- Creato formal/lib/judge.cjs (puro): parseStats, judgeTlc, parseVerdict, judgeZ3, tlcArgs, z3Args. Funzioni piccole (processProblem, statsProblem, tlcProblem) per tenere bassa la complessità.
- Creato formal/lib/pool.cjs: runPool (worker che consumano un indice condiviso, ordine dei risultati per indice) e defaultLimit.
- parseVerdict toglie il BOM; judgeZ3 ignora l'exit code (D4). Reason Z3 non fissati dal contratto: `verdetto <v|vuoto> atteso <e>`, `timeout`, `avvio fallito: <msg>`.
- runPool porta un limite < 1 a 1 (difesa).
- Test: tests/formal-judge.test.cjs, 19 test, tutti passati con node --test.

## Qualità (orchestratore)
Dryer: 0 coppie toccate, 0 motivate, 104 non toccate, log b41280fc0cf5
- Mutante 893c02631b00 equivalente: parseInt di m[0] legge lo stesso primo numero di m[1].
- Crapper sotto 10.
