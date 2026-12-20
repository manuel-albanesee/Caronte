# 04_k1: lettura di 1 file, ON contro OFF

## Obiettivo

Misurare il caso del lookup singolo, quello in cui la regola attuale consiglia Read diretto. Compito: elencare il titolo dell'unico file `docs/*.md`. Nel braccio ON il modello può scegliere `ptc_run`, nel braccio OFF ha solo i tool diretti. Il delta dice se la PTC costa di più già per la sola presenza degli schemi (vedi 02) e per l'eventuale uso del piano. Il conteggio dei `tool_use` per nome in `results.json` mostra cosa ha scelto il modello.

## Fatti

- Specifica della cella `kN` (fixture deterministiche, risposta corretta = tutti i titoli in ordine, nessuna delega) in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- Nella misura in byte il lookup singolo con il runner costava il 137,5% in più ([misura.md](../../ptc-locale/03_misura/output/ptc-locale-001/misura.md)). Qui si misurano token reali.
- Le fixture sono `.md`, quindi esenti dal budget del coordinatore.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell k1 --reps 3 --model sonnet --run-timeout-ms 90000 --deadline-ms 540000 --out .icm/ptc-bench/04_k1/output/ptc-bench-001
```

Se compare `INCOMPLETO`, rilanciare il check. Una guardia A/B fallita o un errore di avvio sono difetti della fase 01. Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/04_k1/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/04_k1/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio (risposta corretta, nessuna delega) e la guardia A/B superata. Il segno del delta non conta.
