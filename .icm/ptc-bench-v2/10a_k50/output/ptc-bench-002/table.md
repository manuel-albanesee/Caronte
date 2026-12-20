# ptc-bench: k50 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 2 | 2 | 0 | 20318.725 [18314.7-22322.75] |
| off | 3 | 3 | 2 | 2 | 0 | 24128.65 [18103.3-30154] |

Delta ON-OFF: -3809.925 (-15.8%); p: 1; verdetto: insufficiente

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | false | risposta | true | 41699.3 | 0.1177 | 4 | {"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | true | 1 | true |  | true | 45000.55 | 0.1194 | 5 | {"Bash":2,"Glob":1,"Grep":1} |
| on | 1 | false | 2 | false | risposta | true | 21503.5 | 0.0394 | 5 | {"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 2 | true |  | true | 30154 | 0.0539 | 7 | {"Bash":3,"Glob":1,"Grep":1,"PowerShell":1} |
| off | 1 | false | 3 | false | risposta | true | 13184.4 | 0.0264 | 3 | {"Bash":1,"Grep":1} |
| on | 1 | false | 3 | true |  | true | 18314.7 | 0.0375 | 5 | {"Glob":1,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | true |  | true | 22322.75 | 0.0431 | 5 | {"Glob":1,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 18103.3 | 0.0363 | 5 | {"Bash":2,"Glob":1,"Grep":1} |
