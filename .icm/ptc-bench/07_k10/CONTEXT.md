# 07_k10: lettura di 10 file, ON contro OFF

## Obiettivo

Misurare un fan-out medio: elencare in ordine alfabetico il titolo di ciascuno dei 10 file `docs/*.md`. Insieme a k20 mostra come cresce il delta con il numero di letture, cioè la pendenza del risparmio oltre il pareggio.

## Fatti

- Specifica della cella `kN` in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- Nella misura in byte il compito analogo su 12 file riduceva i byte del 26,6% ([misura.md](../../ptc-locale/03_misura/output/ptc-locale-001/misura.md)). Qui si misurano i token fatturati di una sessione intera.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell k10 --reps 3 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench/07_k10/output/ptc-bench-001
```

Se compare `INCOMPLETO`, rilanciare il check: la ripresa conserva le ripetizioni già valide. Una guardia A/B fallita o un errore di avvio sono difetti della fase 01. Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/07_k10/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/07_k10/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio e la guardia A/B superata. Il segno del delta non conta.
