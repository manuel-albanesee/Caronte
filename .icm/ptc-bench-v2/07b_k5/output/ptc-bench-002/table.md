# ptc-bench: k5 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 4 | 4 | 0 | 22929.325 [20872.55-29270.45] |
| off | 5 | 5 | 5 | 5 | 0 | 12512.4 [11842.5-12887.7] |

Delta ON-OFF: 10416.925 (83.3%); p: 0.0159; verdetto: nessun-risparmio

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | false | risposta | true | 49039.1 | 0.1243 | 6 | {"Bash":1,"Grep":1,"PowerShell":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | true | 1 | true |  | true | 36034.2 | 0.1022 | 4 | {"Bash":1,"Grep":2} |
| on | 1 | false | 2 | true |  | true | 29270.45 | 0.0481 | 8 | {"Bash":2,"Glob":1,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 2 | true |  | true | 12887.7 | 0.0234 | 4 | {"Bash":1,"Grep":2} |
| off | 1 | false | 3 | true |  | true | 12063.25 | 0.0203 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 1 | false | 3 | false | risposta | true | 20484.05 | 0.034 | 5 | {"Bash":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | true |  | true | 24949 | 0.0408 | 6 | {"Bash":1,"Grep":1,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 11842.5 | 0.0192 | 4 | {"Bash":1,"Grep":2} |
| on | 2 | true | 1 | true |  | true | 48826.4 | 0.122 | 8 | {"Bash":2,"Glob":1,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | true | 1 | true |  | true | 35871.65 | 0.1009 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | false | 2 | true |  | true | 20909.65 | 0.0356 | 6 | {"Grep":2,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | false | 2 | true |  | true | 12512.4 | 0.0218 | 4 | {"Bash":1,"Grep":2} |
| off | 2 | false | 3 | true |  | true | 12530.15 | 0.0218 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | false | 3 | true |  | true | 20872.55 | 0.0356 | 6 | {"Bash":1,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
