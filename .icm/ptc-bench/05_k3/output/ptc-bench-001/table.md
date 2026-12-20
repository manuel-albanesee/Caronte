# ptc-bench: k3 (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 30901 [10868-47389] | 0.0906 [0.0139-0.148] | 252 [212-403] | 2 [2-3] | 4 |
| off | 3 | 30826 [7391-34604] | 0.0901 [0.0123-0.0964] | 394 [223-414] | 2 [2-3] | 4 |

Delta ON-OFF inputEquivalent: 75 (0.2%); costUsd: 0.0005 (0.6%); overlap: 1

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 30901 | 0.0906 | 2 | {"Grep":1} |
| off | 1 | true |  | 34604 | 0.0964 | 3 | {"Glob":1,"Grep":1} |
| off | 2 | true |  | 7391 | 0.0123 | 2 | {"Grep":1} |
| on | 2 | true |  | 10868 | 0.0139 | 3 | {"Bash":2} |
| on | 3 | true |  | 47389 | 0.148 | 2 | {"Grep":1} |
| off | 3 | true |  | 30826 | 0.0901 | 2 | {"Grep":1} |
