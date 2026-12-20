# ptc-bench: k50 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 4 | 4 | 0 | 22229.9 [18314.7-25590.65] |
| off | 5 | 5 | 4 | 4 | 0 | 13716.2 [8077.6-30154] |

Delta ON-OFF: 8513.7 (62.1%); p: 0.3429; verdetto: nessun-risparmio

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
| on | 2 | true | 1 | false | risposta | true | 45477.85 | 0.1211 | 5 | {"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | true | 1 | true |  | true | 32832.65 | 0.1029 | 3 | {"Glob":1,"Grep":1} |
| on | 2 | false | 2 | true |  | true | 25590.65 | 0.0465 | 6 | {"Bash":2,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | false | 2 | true |  | true | 9329.1 | 0.0219 | 3 | {"Glob":1,"Grep":1} |
| off | 2 | false | 3 | true |  | true | 8077.6 | 0.0178 | 3 | {"Glob":1,"Grep":1} |
| on | 2 | false | 3 | true |  | true | 22137.05 | 0.0421 | 5 | {"Glob":1,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
