# ptc-bench: k20 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 4 | 4 | 0 | 25939.725 [21988.9-26265.95] |
| off | 5 | 5 | 5 | 5 | 0 | 15162.15 [12926.4-15366.9] |

Delta ON-OFF: 10777.575 (71.1%); p: 0.0159; verdetto: nessun-risparmio

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | true |  | true | 54259.9 | 0.1359 | 8 | {"Bash":2,"Grep":3,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | true | 1 | true |  | true | 36592.7 | 0.1059 | 4 | {"Bash":1,"Grep":2} |
| on | 1 | false | 2 | false | risposta | true | 20458.2 | 0.0337 | 5 | {"Bash":1,"ToolSearch":1,"mcp__ptc__ptc_run":2} |
| off | 1 | false | 2 | true |  | true | 15317.4 | 0.0341 | 3 | {"Bash":1,"Grep":1} |
| off | 1 | false | 3 | true |  | true | 13410 | 0.0272 | 4 | {"Bash":1,"Grep":2} |
| on | 1 | false | 3 | true |  | true | 26265.95 | 0.0491 | 7 | {"Grep":3,"PowerShell":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | true |  | true | 26176 | 0.0486 | 7 | {"Bash":2,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 12926.4 | 0.0252 | 4 | {"Bash":1,"Grep":2} |
| on | 2 | true | 1 | true |  | true | 53876.25 | 0.1334 | 8 | {"Bash":2,"Grep":2,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | true | 1 | true |  | true | 38311.8 | 0.1125 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | false | 2 | true |  | true | 21988.9 | 0.0415 | 6 | {"Grep":2,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | false | 2 | true |  | true | 15162.15 | 0.0338 | 3 | {"Bash":1,"Grep":1} |
| off | 2 | false | 3 | true |  | true | 15366.9 | 0.0345 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | false | 3 | true |  | true | 25703.45 | 0.0457 | 6 | {"Bash":2,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
