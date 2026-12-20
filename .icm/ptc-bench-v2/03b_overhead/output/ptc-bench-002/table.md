# ptc-bench: overhead (sonnet; bracci on,off)

| braccio | tentativi | conformi | corrette | validi | nonConformi | modelEquivalent mediana [min-max] |
|---|---|---|---|---|---|---|
| on | 5 | 5 | 5 | 5 | 0 | 3476.3 [3476.3-3476.3] |
| off | 5 | 5 | 5 | 5 | 0 | 3473.3 [3473.1-3473.3] |

Delta ON-OFF: 3 (0.1%); p: 0.0079; verdetto: nessun-risparmio

## Ripetizioni

| braccio | segmento | warmup | tentativo | valida | motivo | conforme | modelEquivalent | costUsd | numTurns | tool |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | true | 1 | true |  | true | 26975.4 | 0.0832 | 1 | {} |
| off | 1 | true | 1 | true |  | true | 26937.9 | 0.0831 | 1 | {} |
| on | 1 | false | 2 | true |  | true | 3476.3 | 0.0035 | 1 | {} |
| off | 1 | false | 2 | true |  | true | 3473.3 | 0.0035 | 1 | {} |
| off | 1 | false | 3 | true |  | true | 3473.3 | 0.0035 | 1 | {} |
| on | 1 | false | 3 | true |  | true | 3476.3 | 0.0035 | 1 | {} |
| on | 1 | false | 4 | true |  | true | 3476.3 | 0.0035 | 1 | {} |
| off | 1 | false | 4 | true |  | true | 3473.3 | 0.0035 | 1 | {} |
| on | 2 | true | 1 | true |  | true | 26975.4 | 0.0832 | 1 | {} |
| off | 2 | true | 1 | true |  | true | 26935.4 | 0.0831 | 1 | {} |
| on | 2 | false | 2 | true |  | true | 3476.3 | 0.0035 | 1 | {} |
| off | 2 | false | 2 | true |  | true | 3473.1 | 0.0035 | 1 | {} |
| off | 2 | false | 3 | true |  | true | 3473.1 | 0.0035 | 1 | {} |
| on | 2 | false | 3 | true |  | true | 3476.3 | 0.0035 | 1 | {} |
