# Fase 03_esecuzione: due misure live della suite reali

Run: `.icm/ptc-adoption/run.json` (runId `ptc-adoption-001`). Profilo implementazione-sonnet, classe `sviluppo`. Le sessioni sono a pagamento: le lancia **l'orchestratore**. Il worker scrive solo `handoff.md`.

## Comandi (orchestratore, dalla root, in primo piano)

Prima di iniziare, `tools/ptc-bench`, `tools/ptc-local` e `install.cjs` devono essere senza modifiche non registrate rispetto a HEAD: il verify lo controlla con `git diff --quiet`.

```
PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --profile lettura --reps 5 --budget-usd 4 --out .icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/lettura/results.json
PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --profile bash --reps 3 --budget-usd 6 --out .icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/bash/results.json
node tools/ptc-bench/live-v3.cjs check-results --in .icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/lettura/results.json
node tools/ptc-bench/live-v3.cjs check-results --in .icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/bash/results.json
```

- I casi sono quelli di `real.CASE_IDS` al momento del lancio, quindi anche eventuali R6+ aggiunti dopo la fase 02.
- Se un run si ferma per budget, non si rilancia per completarlo: si dichiara.

## Handoff del worker

`output/ptc-adoption-001/handoff.md` contiene, per ciascun profilo:
- l'esito di `check-results`;
- righe pianificate ed eseguite;
- spesa, warm-up compreso;
- le `summaryLines`.

Se `meta.stoppedForBudget` è `true`, l'handoff contiene la riga letterale `arresto per budget: <profilo>`.

## Uscite

- `output/ptc-adoption-001/lettura/results.json` e `tabella.md`
- `output/ptc-adoption-001/bash/results.json` e `tabella.md`
- `output/ptc-adoption-001/handoff.md`

## Verify

Per ogni profilo:
- `check-results` deve passare;
- meta deve avere questi valori:

| campo | lettura | bash |
|---|---|---|
| `suite` | `reali` | `reali` |
| `profile` | `lettura` | `bash` |
| `reps` | 5 | 3 |
| `budgetUsd` | 4 | 6 |
| `model` | `claude-sonnet-5-5` | `claude-sonnet-5-5` |

- `live` è `true` e `stub` è `false`;
- `planned` è uguale a `CASE_IDS.length × 2 × reps`;
- ci sono 2 warm-up;
- `startedAt` è successivo a quello della misura di `.icm/ptc-real-cases`;
- se il run non si è fermato per budget, i casi eseguiti sono uguali a `CASE_IDS`.

Esenzione dai tool di qualità: la fase non modifica codice.
