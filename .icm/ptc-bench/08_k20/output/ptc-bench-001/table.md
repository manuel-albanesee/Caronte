# ptc-bench: k20 (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 8638 [8636-32230] | 0.0182 [0.0175-0.0984] | 582 [519-603] | 2 [2-2] | 3 |
| off | 3 | 8631 [7913-32199] | 0.0175 [0.015-0.0976] | 515 [498-534] | 2 [2-2] | 3 |

Delta ON-OFF inputEquivalent: 7 (0.1%); costUsd: 0.0007 (3.9%); overlap: 1

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 32230 | 0.0984 | 2 | {"Grep":1} |
| off | 1 | true |  | 32199 | 0.0976 | 2 | {"Grep":1} |
| off | 2 | true |  | 8631 | 0.0175 | 2 | {"Grep":1} |
| on | 2 | true |  | 8636 | 0.0182 | 2 | {"Grep":1} |
| on | 3 | true |  | 8638 | 0.0175 | 2 | {"Grep":1} |
| off | 3 | true |  | 7913 | 0.015 | 2 | {"Grep":1} |
