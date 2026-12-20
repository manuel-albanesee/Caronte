# 06_k5: lettura di 5 file, ON contro OFF

## Obiettivo

Misurare il punto in cui la regola attuale («>= 5 letture: usa `ptc_run`») fa passare alla PTC. Compito: elencare in ordine alfabetico il titolo di ciascuno dei 5 file `docs/*.md`. Se il delta di `inputEquivalent` è negativo e senza overlap, la soglia è giustificata. Altrimenti la fase 09 lo deve dire.

## Fatti

- Specifica della cella `kN` in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- Il braccio ON non obbliga il modello a usare `ptc_run`: segue la regola installata, come in una sessione reale. Il conteggio dei `tool_use` per nome dice se l'ha usato.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell k5 --reps 3 --model sonnet --run-timeout-ms 90000 --deadline-ms 540000 --out .icm/ptc-bench/06_k5/output/ptc-bench-001
```

Se compare `INCOMPLETO`, rilanciare il check. Una guardia A/B fallita o un errore di avvio sono difetti della fase 01. Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/06_k5/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/06_k5/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio e la guardia A/B superata. Il segno del delta non conta.
