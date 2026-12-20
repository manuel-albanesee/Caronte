# ptc-bench: k20 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 2 | 2 | 0 | 26220.975 [26176-26265.95] |
| off | 3 | 3 | 3 | 3 | 0 | 13410 [12926.4-15317.4] |

Delta ON-OFF: 12810.975 (95.5%); p: 0.2; verdetto: insufficiente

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
