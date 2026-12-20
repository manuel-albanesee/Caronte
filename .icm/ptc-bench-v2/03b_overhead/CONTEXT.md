# 03b_overhead: overhead fisso, completamento a 5

## Obiettivo

Portare la cella overhead a 5 ripetizioni valide per braccio. La fase riprende i run di 03a e apre un nuovo segmento con 1 riscaldamento.

## Fatti

- `--resume-from` copia i run di 03a in questa cartella e apre il segmento max+1. Il nuovo segmento rifà il riscaldamento perché la cache del prompt sarà scaduta.
- `--reps 5` è il totale, comprese le ripetizioni ereditate.
- Se `output/ptc-bench-002/results.json` esiste già, prosegue quello. Dopo più di 300 s apre un nuovo segmento.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../03a_overhead/output/ptc-bench-002/results.json`
- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice né i file di 03a.
2. Con `INCOMPLETO` per deadline, rieseguire check.
3. Con tentativi esauriti, leggere `reason` e segnalare BLOCCATO.

## Output

- `output/ptc-bench-002/results.json` (contiene `summary` e `verdict`)
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell overhead --resume-from .icm/ptc-bench-v2/03a_overhead/output/ptc-bench-002/results.json --warmup 1 --reps 5 --max-attempts 4 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/03b_overhead/output/ptc-bench-002
```
