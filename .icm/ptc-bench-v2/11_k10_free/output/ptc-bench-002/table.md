# ptc-bench: k10 (sonnet; bracci on-free)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on-free | 5 | 5 | 5 | 5 | 0 | 21828.35 [20872.65-29692] |

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on-free | 1 | true | 1 | true |  | true | 44504 | 0.1176 | 6 | {"Bash":2,"Grep":2,"mcp__ptc__ptc_run":1} |
| on-free | 1 | false | 2 | true |  | true | 21828.35 | 0.0394 | 6 | {"Bash":2,"Grep":2,"ToolSearch":1} |
| on-free | 1 | false | 3 | true |  | true | 21944.7 | 0.0403 | 5 | {"Bash":2,"Grep":1,"mcp__ptc__ptc_run":1} |
| on-free | 1 | false | 4 | true |  | true | 29692 | 0.0509 | 8 | {"Bash":4,"Grep":2,"mcp__ptc__ptc_run":1} |
| on-free | 1 | false | 5 | true |  | true | 20872.65 | 0.0356 | 6 | {"Bash":2,"Grep":2,"mcp__ptc__ptc_run":1} |
| on-free | 1 | false | 6 | true |  | true | 21325.15 | 0.0386 | 6 | {"Bash":1,"Grep":2,"PowerShell":1,"mcp__ptc__ptc_run":1} |
