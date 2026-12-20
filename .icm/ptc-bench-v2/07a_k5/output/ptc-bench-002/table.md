# ptc-bench: k5 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 2 | 2 | 0 | 27109.725 [24949-29270.45] |
| off | 3 | 3 | 3 | 3 | 0 | 12063.25 [11842.5-12887.7] |

Delta ON-OFF: 15046.475 (124.7%); p: 0.2; verdetto: insufficiente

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
