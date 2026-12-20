# ptc-bench: k1 (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 11078 [11019-34581] | 0.0167 [0.0161-0.096] | 390 [382-433] | 3 [3-3] | 6 |
| off | 3 | 14610 [10936-38082] | 0.0202 [0.0154-0.0993] | 367 [337-413] | 4 [3-4] | 8 |

Delta ON-OFF inputEquivalent: -3532 (-24.2%); costUsd: -0.0034 (-17.0%); overlap: 1

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 34581 | 0.096 | 3 | {"Grep":1,"Glob":1} |
| off | 1 | true |  | 38082 | 0.0993 | 4 | {"Bash":1,"Grep":1,"Glob":1} |
| off | 2 | true |  | 10936 | 0.0154 | 3 | {"Grep":1,"Glob":1} |
| on | 2 | true |  | 11019 | 0.0161 | 3 | {"Grep":1,"Glob":1} |
| on | 3 | true |  | 11078 | 0.0167 | 3 | {"Grep":1,"Glob":1} |
| off | 3 | true |  | 14610 | 0.0202 | 4 | {"Bash":1,"Grep":1,"Glob":1} |
