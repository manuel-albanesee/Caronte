# 02_overhead: overhead fisso del coordinatore

## Obiettivo

Misurare quanto costa avere il server `ptc` registrato quando non serve: un compito banale («rispondi solo OK», nessun tool) in ON e in OFF. La differenza delle mediane di `inputEquivalent` stima il costo fisso degli schemi di `ptc_run` e `ptc_validate` e delle istruzioni del server, pagato a ogni sessione.

## Fatti

- Lo script e il formato sono definiti in [01_script/CONTEXT.md](../01_script/CONTEXT.md). Flag effettivi e scelte di implementazione sono nell'handoff della fase 01.
- Modello fissato a `sonnet` in tutte le fasi di misura, per confrontabilità e costo. I conteggi dei token dipendono poco dal modello, che va comunque dichiarato nei limiti.
- Con l'abbonamento `total_cost_usd` è un equivalente a listino, non un addebito.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff `.icm/ptc-bench/01_script/output/ptc-bench-001/handoff.md`. Sono il codice e le regole che determinano cosa viene installato e misurato: se cambiano, la misura va rifatta.

## Da fare

La fase non ha lavoro di scrittura per un worker. Il lavoro è il `verify`, che l'orchestratore lancia con `icm.cjs check` dalla root:

```
node tools/ptc-bench/ptc-bench.cjs --cell overhead --reps 3 --model sonnet --run-timeout-ms 90000 --deadline-ms 540000 --out .icm/ptc-bench/02_overhead/output/ptc-bench-001
```

Se il check fallisce:

- `INCOMPLETO: rilanciare per riprendere` (deadline): rilanciare il check, che riprende dalle ripetizioni già valide.
- Guardia A/B fallita (ptc assente in ON o presente in OFF), errore di avvio di `claude` o di installazione: è un difetto della fase 01. Si corregge lì con nuova evidenza (il log del check), senza modificare gli output a mano.
- Troppe ripetizioni non valide: leggere i motivi in `results.json` prima di decidere se è un difetto del prompt (fase 01) o rumore.

Non modificare `results.json` né `table.md` a mano e non scartare ripetizioni valide.

## Output

- `.icm/ptc-bench/02_overhead/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/02_overhead/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso: exit 0 solo con almeno 3 ripetizioni valide per braccio, la guardia A/B superata e i file scritti come JSON e markdown validi. Il segno del delta non conta: anche un esito sfavorevole alla PTC è un risultato.
