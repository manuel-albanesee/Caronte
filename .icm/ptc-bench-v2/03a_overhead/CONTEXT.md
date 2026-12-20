# 03a_overhead: overhead fisso, segmento 0

## Obiettivo

Misurare il costo fisso del coordinatore con PTC attiva e con PTC disattiva. Il prompt è `Rispondi solo OK` e la ripetizione è conforme solo se non usa alcuno strumento. Ottenere 1 riscaldamento e 3 ripetizioni valide per braccio.

## Fatti

- La differenza ON-OFF qui è il costo delle descrizioni degli strumenti MCP `ptc` nel contesto. È la quota da recuperare con il fan-out.
- Il riscaldamento (`warmup:true`) è escluso dalle statistiche.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice.
2. Se l'uscita è 1 per deadline (`INCOMPLETO`), rieseguire check: lo script riprende da `output/ptc-bench-002/results.json`.
3. Se l'uscita è 1 per tentativi esauriti, leggere `reason` dei run e segnalare BLOCCATO con il motivo prevalente.

## Output

- `output/ptc-bench-002/results.json`
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell overhead --warmup 1 --reps 3 --max-attempts 5 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/03a_overhead/output/ptc-bench-002
```
