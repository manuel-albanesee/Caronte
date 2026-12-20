# ptc-bench: overhead-delega (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 3 | 2 | 2 | 2 | 1 | 20712.85 [17484.75-23940.95] |
| off | 3 | 3 | 3 | 3 | 0 | 22319.5 [20703.8-22834.35] |

Delta ON-OFF: -1606.65 (-7.2%); p: 1; verdetto: insufficiente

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
