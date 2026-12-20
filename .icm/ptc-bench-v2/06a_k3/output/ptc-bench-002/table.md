# ptc-bench: k3 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 1 | 1 | 0 | 21430.2 [21430.2-21430.2] |
| off | 3 | 3 | 3 | 3 | 0 | 12440.1 [11876.15-15495.5] |

Delta ON-OFF: 8990.1 (72.3%); p: 0.5; verdetto: insufficiente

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
