# ptc-bench: k5 (sonnet; bracci on,off)

acceptance: ok

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 1 | 1 | 1 | 1 | 0 | 52447.45 [52447.45-52447.45] |
| off | 1 | 1 | 1 | 1 | 0 | 35108.8 [35108.8-35108.8] |

Delta ON-OFF: 17338.65 (49.4%); p: 1; verdetto: insufficiente

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | false | 1 | true |  | true | 52447.45 | 0.1258 | 7 | {"Bash":2,"Grep":1,"Read":1,"ToolSearch":1,"mcp__ptc__ptc_run":1} |
| off | 1 | false | 1 | true |  | true | 35108.8 | 0.098 | 3 | {"Bash":1,"Grep":1} |
