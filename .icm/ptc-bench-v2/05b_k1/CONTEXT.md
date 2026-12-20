# 05b_k1: curva k=1, completamento a 5

## Obiettivo

Portare la cella k1 a 5 ripetizioni valide per braccio. La fase riprende 05a e apre un nuovo segmento con 1 riscaldamento.

## Fatti

- Si applicano le regole di `--resume-from` e dei segmenti del protocollo (sezione 2).
- `--reps 5` è il totale, comprese le ripetizioni ereditate.
- La conformità segue la sezione 5 del protocollo.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../05a_k1/output/ptc-bench-002/results.json`
- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice né i file di 05a.
2. Con `INCOMPLETO` per deadline, rieseguire check.
3. Con tentativi esauriti, leggere `reason` e segnalare BLOCCATO.

## Output

- `output/ptc-bench-002/results.json` (contiene `summary`, `delta` e `verdict`)
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell k1 --resume-from .icm/ptc-bench-v2/05a_k1/output/ptc-bench-002/results.json --warmup 1 --reps 5 --max-attempts 4 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/05b_k1/output/ptc-bench-002
```
