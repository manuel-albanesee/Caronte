# 07_misura — misura completa

ROUTING: meccanica · profilo implementazione-haiku (lotti ripristinabili); il coordinatore rilancia.

## Obiettivo
Eseguire le 48 sessioni misurate con i tagli decisi dal pilota, entro il tetto totale approvato (pilota compreso), e raccogliere le revisioni cieche.

## Input
- protocol.json di 01, `budget.json` di 05, `pilot.json` di 06
- `tools/caronte-bench/bench.cjs`, `tasks.cjs`, `review.cjs`

## Procedura
1. Parte solo se `pilot.decision` è `procedi`.
2. Con `CARONTE_BENCH_LIVE=1`, esegui i lotti con `node tools/caronte-bench/bench.cjs run --max-sessions 2 --state .icm/bench-kit/07_misura/output/bench-kit-001/state --budget <budget.json> --pilot-in <pilot.json> --out .icm/bench-kit/07_misura/output/bench-kit-001/results.json`, una delega per lotto.
3. Se il budget residuo non basta, il runner applica il taglio successivo nell'ordine del protocollo. Se si arriva a `sospendi-e-chiedi`, si ferma e il coordinatore chiede all'utente.
4. Una volta congelati, protocollo, lavori, soglie e regola di decisione non si cambiano. Un cambiamento invalida la misura: i digest falliscono.

## Output
- `.icm/bench-kit/07_misura/output/bench-kit-001/results.json`
- `.icm/bench-kit/07_misura/output/bench-kit-001/handoff.md`

## Formato di results.json (controllato dal verify)
- `frozen: {protocolSha256, tasksDigest}`.
- `cuts`: prefisso di `protocol.budget.cuts`, senza `sospendi-e-chiedi`.
- `sessions`: le righe valgono come in 06.
  - Repliche per braccio e lavoro: 1..reps, ma solo 1 per T2 e T6 con il taglio `rep-singola-T2-T6`.
  - `resumes` va da 0 a maxResumes, oppure è 0 con il taglio `resume=0`.
- `discarded` e `failed`: id delle righe non di warm-up con lo stato corrispondente, nello stesso ordine di `sessions`.
- `reviews`: `[{sessionId, scores, notes, model}]` per ogni riga ok; con `review-rep-singola` solo per rep 1. Ognuna supera `review.validateReview`.
- `costs: {sessionsUsd, reviewsUsd}`: `sessionsUsd` è la somma dei costi delle righe, e `pilot.totalCostUsd + sessionsUsd + reviewsUsd` non supera `budget.capsUsd.total`.

## Verify
- `pilot.decision` uguale a `procedi`.
- `bench.cjs check` su results.json.
- I digest congelati, i tagli, le repliche, i resume, gli scarti, le revisioni e i costi descritti sopra.

## Qualità
Nessun codice scritto: tool di qualità non applicabili.

## Arresto
Verify verde, oppure stop su `sospendi-e-chiedi` con richiesta all'utente.
