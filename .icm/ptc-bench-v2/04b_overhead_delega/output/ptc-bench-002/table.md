# ptc-bench: overhead-delega (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 2 | 2 | 2 | 3 | 20712.85 [17484.75-23940.95] |
| off | 5 | 5 | 5 | 5 | 0 | 20703.8 [18357.45-22834.35] |

Delta ON-OFF: 9.05 (0.0%); p: 1; verdetto: insufficiente

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | true |  | true | 46778.8 | 0.1085 | 2 | {"Agent":1} |
| off | 1 | true | 1 | true |  | true | 47993.75 | 0.1078 | 1 | {"Agent":1} |
| on | 1 | false | 2 | true |  | true | 23940.95 | 0.0343 | 1 | {"Agent":1} |
| off | 1 | false | 2 | true |  | true | 22319.5 | 0.0333 | 1 | {"Agent":1} |
| off | 1 | false | 3 | true |  | true | 22834.35 | 0.0331 | 1 | {"Agent":1} |
| on | 1 | false | 3 | false | non-conforme | false | 15355.75 | 0.0198 | 2 | {"Agent":1} |
| on | 1 | false | 4 | true |  | true | 17484.75 | 0.0208 | 2 | {"Agent":1} |
| off | 1 | false | 4 | true |  | true | 20703.8 | 0.0286 | 1 | {"Agent":1} |
| on | 2 | true | 1 | false | non-conforme | false | 46163.3 | 0.1125 | 1 | {"Agent":1} |
| off | 2 | true | 1 | true |  | true | 44302.75 | 0.1134 | 1 | {"Agent":1} |
| on | 2 | false | 2 | false | non-conforme | false | 22341.1 | 0.0349 | 1 | {"Agent":1} |
| off | 2 | false | 2 | true |  | true | 18357.45 | 0.0311 | 1 | {"Agent":1} |
| off | 2 | false | 3 | true |  | true | 18681.95 | 0.0306 | 1 | {"Agent":1} |
| on | 2 | false | 3 | false | non-conforme | false | 19749.7 | 0.0328 | 1 | {"Agent":1} |
