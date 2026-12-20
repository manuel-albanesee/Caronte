# ptc-bench: k10 (sonnet)

| braccio | n | inputEquivalent | costUsd | output | numTurns | chiamate tool |
|---|---|---|---|---|---|---|
| on | 3 | 8312 [8282-31094] | 0.0152 [0.0148-0.0926] | 387 [363-391] | 2 [2-2] | 3 |
| off | 3 | 7332 [6998-31725] | 0.0119 [0.0107-0.0939] | 367 [317-375] | 2 [2-2] | 3 |

Delta ON-OFF inputEquivalent: 980 (13.4%); costUsd: 0.0033 (27.6%); overlap: 1

## Ripetizioni

| braccio | tentativo | valida | motivo | inputEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|
| on | 1 | true |  | 31094 | 0.0926 | 2 | {"Grep":1} |
| off | 1 | true |  | 31725 | 0.0939 | 2 | {"Grep":1} |
| off | 2 | true |  | 7332 | 0.0119 | 2 | {"Grep":1} |
| on | 2 | true |  | 8312 | 0.0152 | 2 | {"Grep":1} |
| on | 3 | true |  | 8282 | 0.0148 | 2 | {"Grep":1} |
| off | 3 | true |  | 6998 | 0.0107 | 2 | {"Grep":1} |
