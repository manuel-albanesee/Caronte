# 05_k3: lettura di 3 file, ON contro OFF

## Obiettivo

Misurare la fascia 1-4 letture, dove l'ipotesi è che le chiamate dirette convengano: il piano JSON e gli schemi costano più delle poche Read risparmiate. Compito: elencare in ordine alfabetico il titolo di ciascuno dei 3 file `docs/*.md`. Il delta ON meno OFF di `inputEquivalent` e `costUsd`, con il flag `overlap`, conferma o smentisce l'ipotesi con token reali.

## Fatti

- Specifica della cella `kN` in [01_script/CONTEXT.md](../01_script/CONTEXT.md).
- La regola attuale di `CLAUDE.md` consiglia `ptc_run` da 5 letture in su: questa fase e la 06 dicono se la soglia è nel punto giusto.

## Input

`tools/ptc-bench/ptc-bench.cjs`, `tests/ptc-bench.test.cjs`, `install.cjs`, `ptc-mcp.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`, `CLAUDE.md` e l'handoff della fase 01.

## Da fare

Nessuna scrittura da parte di un worker. L'orchestratore lancia il `verify` con `icm.cjs check`:

```
node tools/ptc-bench/ptc-bench.cjs --cell k3 --reps 3 --model sonnet --run-timeout-ms 90000 --deadline-ms 540000 --out .icm/ptc-bench/05_k3/output/ptc-bench-001
```

Se compare `INCOMPLETO`, rilanciare il check. Una guardia A/B fallita o un errore di avvio sono difetti della fase 01. Non modificare gli output a mano.

## Output

- `.icm/ptc-bench/05_k3/output/ptc-bench-001/results.json`
- `.icm/ptc-bench/05_k3/output/ptc-bench-001/table.md`

## Verifica

Il `verify` stesso. Exit 0 solo con almeno 3 ripetizioni valide per braccio e la guardia A/B superata. Il segno del delta non conta.
