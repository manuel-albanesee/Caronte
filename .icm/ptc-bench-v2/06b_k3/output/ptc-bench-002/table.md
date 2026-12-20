# ptc-bench: k3 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 3 | 3 | 0 | 28953.1 [21430.2-33999.25] |
| off | 5 | 5 | 5 | 5 | 0 | 15495.5 [11876.15-16742] |

Delta ON-OFF: 13457.6 (86.8%); p: 0.0357; verdetto: accuratezza-inferiore

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | true |  | true | 48684.9 | 0.121 | 6 | {"Bash":2,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | true | 1 | true |  | true | 39636.7 | 0.1056 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 1 | false | 2 | true |  | true | 21430.2 | 0.0376 | 5 | {"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 2 | true |  | true | 12440.1 | 0.0213 | 4 | {"Bash":1,"Grep":2} |
| off | 1 | false | 3 | true |  | true | 15495.5 | 0.0232 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 1 | false | 3 | false | risposta | true | 20400.1 | 0.0335 | 5 | {"Bash":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | false | risposta | true | 24789.05 | 0.0414 | 6 | {"Bash":1,"PowerShell":1,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 11876.15 | 0.0189 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | true | 1 | true |  | true | 49324.5 | 0.1236 | 6 | {"Glob":1,"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | true | 1 | true |  | true | 39537.5 | 0.105 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 2 | false | 2 | true |  | true | 28953.1 | 0.0465 | 8 | {"Bash":1,"Glob":1,"Grep":2,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | false | 2 | true |  | true | 16742 | 0.0273 | 4 | {"Bash":1,"Glob":1,"Grep":1} |
| off | 2 | false | 3 | true |  | true | 16632.3 | 0.0279 | 5 | {"Bash":1,"Glob":1,"Grep":2} |
| on | 2 | false | 3 | true |  | true | 33999.25 | 0.0578 | 9 | {"Bash":1,"Glob":1,"Grep":3,"PowerShell":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
