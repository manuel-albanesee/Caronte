# 05a_k1: curva k=1, segmento 0

## Obiettivo

Misurare il compito di aggregazione su 1 documento con PTC (braccio ON) e senza (braccio OFF). Ottenere 1 riscaldamento e 3 ripetizioni valide e conformi per braccio.

## Fatti

- Si usano prompt, fixture, conformità e metriche della `../input/protocollo-misura.md`, sezioni 3-6.
- Una ripetizione ON è conforme solo con almeno 1 `mcp__ptc__ptc_run` e al massimo 1 Read/Grep/Glob/Bash.
- Una ripetizione OFF è conforme solo con 0 strumenti `mcp__ptc__*`.
- Il riscaldamento è escluso dalle statistiche.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice.
2. Con `INCOMPLETO` per deadline, rieseguire check: lo script riprende da `output/ptc-bench-002/results.json`.
3. Con tentativi esauriti, leggere `reason` e `conforme` dei run e segnalare BLOCCATO. Se ON non è conforme in modo ripetuto, tornare a 01 con una nuova decisione.

## Output

- `output/ptc-bench-002/results.json`
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell k1 --warmup 1 --reps 3 --max-attempts 5 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/05a_k1/output/ptc-bench-002
```
