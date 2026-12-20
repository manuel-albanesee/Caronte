# ptc-bench: k1 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 1 | 1 | 0 | 24794.4 [24794.4-24794.4] |
| off | 3 | 3 | 3 | 3 | 0 | 15931.15 [15831.85-16046.15] |

Delta ON-OFF: 8863.25 (55.6%); p: 0.5; verdetto: insufficiente

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | true |  | true | 56643.15 | 0.1318 | 9 | {"Bash":2,"Glob":1,"Grep":3,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | true | 1 | true |  | true | 34889.1 | 0.0972 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 1 | false | 2 | false | risposta | true | 32450.25 | 0.0495 | 8 | {"Bash":2,"Glob":1,"Grep":1,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 2 | true |  | true | 15931.15 | 0.0243 | 4 | {"Bash":1,"Glob":1,"Grep":1} |
| off | 1 | false | 3 | true |  | true | 15831.85 | 0.0237 | 4 | {"Bash":1,"Glob":1,"Grep":1} |
| on | 1 | false | 3 | true |  | true | 24794.4 | 0.0399 | 7 | {"Glob":1,"Grep":3,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | false | risposta | true | 28619.9 | 0.0446 | 7 | {"Bash":1,"Glob":1,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 16046.15 | 0.025 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
