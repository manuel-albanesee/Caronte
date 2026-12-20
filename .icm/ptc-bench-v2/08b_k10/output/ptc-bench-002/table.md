# ptc-bench: k10 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 3 | 3 | 0 | 25881.7 [22294.25-28823] |
| off | 5 | 5 | 5 | 5 | 0 | 13074.35 [12406.1-13647.2] |

Delta ON-OFF: 12807.35 (98.0%); p: 0.0357; verdetto: accuratezza-inferiore

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | false | risposta | true | 48886.75 | 0.1228 | 7 | {"Bash":2,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":2} |
| off | 1 | true | 1 | true |  | true | 36150.2 | 0.1026 | 3 | {"Bash":1,"Grep":1} |
| on | 1 | false | 2 | true |  | true | 25881.7 | 0.0449 | 6 | {"Bash":2,"Grep":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 2 | true |  | true | 12985.1 | 0.0248 | 3 | {"Bash":1,"Grep":1} |
| off | 1 | false | 3 | true |  | true | 13569.4 | 0.0265 | 3 | {"Bash":1,"Grep":1} |
| on | 1 | false | 3 | false | risposta | true | 24214.4 | 0.0382 | 6 | {"Bash":2,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| on | 1 | false | 4 | true |  | true | 28823 | 0.0455 | 7 | {"Bash":3,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 4 | true |  | true | 13647.2 | 0.026 | 3 | {"Bash":1,"Grep":1} |
| on | 2 | true | 1 | true |  | true | 55975.2 | 0.1397 | 9 | {"Bash":2,"Grep":3,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | true | 1 | true |  | true | 36115.15 | 0.1029 | 4 | {"Bash":1,"Grep":2} |
| on | 2 | false | 2 | true |  | true | 22294.25 | 0.042 | 5 | {"Grep":2,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 2 | false | 2 | true |  | true | 13074.35 | 0.0248 | 4 | {"Bash":1,"Grep":2} |
| off | 2 | false | 3 | true |  | true | 12406.1 | 0.0225 | 4 | {"Bash":1,"Grep":2} |
| on | 2 | false | 3 | false | risposta | true | 42586.05 | 0.0724 | 11 | {"Bash":3,"Grep":3,"PowerShell":1,"ToolSearch":1,"mcp__ptc__ptc_run":1,"mcp__ptc__ptc_validate":1} |
