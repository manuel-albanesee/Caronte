# 10a_k50: curva k=50, segmento 0

## Obiettivo

Misurare il compito di aggregazione su 50 documenti con il braccio ON e il braccio OFF. Ottenere 1 riscaldamento e 3 ripetizioni valide e conformi per braccio.

## Fatti

- Si usano prompt, fixture, conformità e metriche della `../input/protocollo-misura.md`, sezioni 3-6.
- Per k=50 la risposta ha il formato `doc-NN.md | <n>` (sezione 4 del protocollo), così l'output resta entro i limiti di ptc-local.
- La durata per ripetizione è la più alta del run. Se la deadline interrompe il lavoro, il segmento si completa rieseguendo check.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice.
2. Con `INCOMPLETO` per deadline, rieseguire check.
3. Con tentativi esauriti, leggere `reason` e `conforme` e segnalare BLOCCATO. Se ON non è conforme in modo ripetuto, tornare a 01.

## Output

- `output/ptc-bench-002/results.json`
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell k50 --warmup 1 --reps 3 --max-attempts 5 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/10a_k50/output/ptc-bench-002
```
