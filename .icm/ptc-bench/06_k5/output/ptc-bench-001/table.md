# ptc-bench: k5 (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 11349 [10927-34506] | 0.0166 [0.0161-0.0953] | 334 [334-414] | 3 [3-3] | 6 |
| off | 3 | 7172 [6985-30898] | 0.0101 [0.0099-0.0903] | 223 [223-315] | 2 [2-2] | 3 |

Delta ON-OFF inputEquivalent: 4177 (58.2%); costUsd: 0.0065 (63.6%); overlap: 1

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 34506 | 0.0953 | 3 | {"Bash":2} |
| off | 1 | true |  | 30898 | 0.0903 | 2 | {"Grep":1} |
| off | 2 | true |  | 7172 | 0.0099 | 2 | {"Grep":1} |
| on | 2 | true |  | 10927 | 0.0161 | 3 | {"Bash":1,"Grep":1} |
| on | 3 | true |  | 11349 | 0.0166 | 3 | {"Bash":1,"Grep":1} |
| off | 3 | true |  | 6985 | 0.0101 | 2 | {"Grep":1} |
