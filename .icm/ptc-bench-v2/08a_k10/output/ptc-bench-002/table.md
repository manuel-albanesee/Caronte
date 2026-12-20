# ptc-bench: k10 (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 3 | 2 | 2 | 0 | 27352.35 [25881.7-28823] |
| off | 3 | 3 | 3 | 3 | 0 | 13569.4 [12985.1-13647.2] |

Delta ON-OFF: 13782.95 (101.6%); p: 0.2; verdetto: insufficiente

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
