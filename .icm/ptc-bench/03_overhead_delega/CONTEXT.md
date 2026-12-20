# 03_overhead_delega: overhead fisso di una delega a ricerca-haiku

## Obiettivo

Misurare il costo fisso della PTC nelle deleghe. Il coordinatore delega a `ricerca-haiku` la lettura del titolo di un solo file, che è un caso in cui la PTC non serve. Si confronta ON con OFF e si separano i token per modello tramite `modelUsage`: coordinatore (sonnet) e subagent (haiku). Il delta mostra quanto pesano gli schemi dei tool `ptc` nel contesto del subagent, oltre a quelli del coordinatore misurati in 02.

## Fatti

- Specifica della cella `overhead-delega` (brief a sei sezioni, `ROUTING: ricerca`, `FSR_SKIP: benchmark`, validità solo con tool_use `Agent`/`Task` e titolo corretto) in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- `ricerca-haiku` ha i tool `ptc` nel profilo: con ON il subagent li riceve, con OFF il server non c'è.
- La delega passa dai validatori del routing installati nel progetto temporaneo. Lo script imposta `FSR_HOME` e `CARONTE_SKILL_INDEX` verso `.caronte/.fsr` del repo.
- Modello del coordinatore: `sonnet`. Quello del subagent lo fissa il profilo.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md`, `.claude/agents/ricerca-haiku.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell overhead-delega --reps 3 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench/03_overhead_delega/output/ptc-bench-001
```

Come gestire i fallimenti:

- `INCOMPLETO`: rilanciare il check.
- Deleghe bloccate dal validatore (brief rifiutato, FSR non trovato) o guardia A/B fallita: difetto della fase 01, da correggere lì con il log come evidenza.
- Ripetizioni senza delega: non valide per costruzione. Se lo sono tutte, il prompt va rivisto in 01.

Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/03_overhead_delega/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/03_overhead_delega/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio, ciascuna con una delega effettiva e il titolo corretto, e con `modelUsage` registrato. Il segno del delta non conta.
