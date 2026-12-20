# 04a_overhead_delega: delega a ricerca-haiku, segmento 0

## Obiettivo

Misurare il costo di una delega reale. Il coordinatore sonnet delega il compito k5 a `ricerca-haiku` con un brief a sei sezioni e la frase del braccio. Si somma `modelUsage` di tutti i modelli. Ottenere 1 riscaldamento e 3 ripetizioni valide per braccio.

## Fatti

- La conformità si giudica sugli strumenti del subagent (`subToolUses`, eventi con `parent_tool_use_id` valorizzato).
- Se lo stream non espone gli eventi del subagent:
  - si registrano `conforme:null` e `conformanceVerifiable:false`;
  - la ripetizione resta valida se la risposta è corretta;
  - il report lo dichiara come limite.
- Senza Agent/Task la ripetizione non è conforme.
- `ricerca-haiku` dispone di `mcp__ptc__ptc_run`.
- `PTC_BENCH_CLAUDE` non deve essere impostato.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`, `../../../.claude/agents/ricerca-haiku.md`

## Da fare

1. Eseguire il verify. Non modificare codice.
2. Con `INCOMPLETO` per deadline, rieseguire check.
3. Con tentativi esauriti, leggere `reason` e segnalare BLOCCATO.

## Output

- `output/ptc-bench-002/results.json`
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell overhead-delega --warmup 1 --reps 3 --max-attempts 5 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/04a_overhead_delega/output/ptc-bench-002
```
