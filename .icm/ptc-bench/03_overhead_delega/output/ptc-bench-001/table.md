# ptc-bench: overhead-delega (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 4632 [4582-5215] | 0.0231 [0.0213-0.1041] | 115 [112-136] | 1 [1-1] | 7 |
| off | 3 | 7620 [7599-31821] | 0.014 [0.0137-0.0966] | 461 [456-466] | 2 [2-2] | 6 |

Delta ON-OFF inputEquivalent: -2988 (-39.2%); costUsd: 0.0091 (65.2%); overlap: 0

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 4632 | 0.1041 | 1 | {"Agent":1,"Read":1,"Grep":1} |
| off | 1 | true |  | 31821 | 0.0966 | 2 | {"Agent":1,"Read":1} |
| off | 2 | true |  | 7620 | 0.014 | 2 | {"Agent":1,"Read":1} |
| on | 2 | true |  | 5215 | 0.0231 | 1 | {"Agent":1,"Read":1} |
| on | 3 | true |  | 4582 | 0.0213 | 1 | {"Agent":1,"Read":1} |
| off | 3 | true |  | 7599 | 0.0137 | 2 | {"Agent":1,"Read":1} |
