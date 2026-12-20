# 08_k20: lettura di 20 file, ON contro OFF

## Obiettivo

Misurare un fan-out ampio: elencare in ordine alfabetico il titolo di ciascuno dei 20 file `docs/*.md`. È il caso più favorevole alla PTC. Se anche qui il delta non è negativo senza overlap, la PTC non fa risparmiare in token reali su questo tipo di compito.

## Fatti

- Specifica della cella `kN` in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- Le fixture sono `.md`, esenti dal budget del coordinatore: le 20 letture dirette del braccio OFF non vengono bloccate dall'hook `coordinator-budget`. Se lo fossero, il braccio OFF risulterebbe falsato e la fase 09 deve segnalarlo.
- Con `--max-turns 12` il braccio OFF deve poter leggere 20 file: il modello può emettere più tool_use in parallelo nello stesso turno. Ripetizioni troncate per i turni risultano non valide (risposta incompleta) e il motivo è registrato.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell k20 --reps 3 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench/08_k20/output/ptc-bench-001
```

Come gestire i fallimenti:

- `INCOMPLETO`: rilanciare il check.
- Molte ripetizioni OFF non valide per turni esauriti: è un difetto di configurazione della fase 01 (per esempio `--max-turns`), da correggere lì con il log come evidenza. Il braccio OFF non va penalizzato.

Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/08_k20/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/08_k20/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio e la guardia A/B superata. Il segno del delta non conta.
