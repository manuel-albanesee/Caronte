# Handoff fase 13_bench (offline)

## Azioni e motivi
- A. `tools/ptc-bench/scenarios-v3.cjs`: scenari B01-B12 con generatore seedato (mulberry32, seed 20260512) e oracolo calcolato dalla struttura (`spec`), non dai contenuti serializzati. Varianti A-E, stati freddo/caldo, `planRuns` e `presetPlan`. B11 oltre 20000 file solo in memoria e pigro. B12 su snapshot congelato.
- B. `tools/ptc-bench/metrics-v3.cjs`: accuratezza, costo per successo, risparmio, retry, p95, bootstrap su blocchi (max 1000 iterazioni nei test), `decide` con soglie 15%, limite inferiore > 0, p95 <= 110%, almeno 10 run. Denominatori nulli: `null` con motivo, mai NaN o Infinity.
- C. `tools/ptc-bench/ptc-bench.cjs`: sottocomando `v3` con `--dry-run` (modello stub deterministico, seriale) e `--live` con guardia di spesa (env `PTC_BENCH_V3_LIVE=1`, `--budget-usd` > 0, `runRow` iniettato; altrimenti UsageError, exit 2, nessuna chiamata). Cella storica e `report` invariati.
- D. `docs/Caronte_PTC_Benchmark.md`: sottosezione `### Protocollo v3 (offline)` dentro Limiti. Scelta `###` perche `tests/ptc-bench-doc.test.cjs` richiede esattamente le 7 sezioni `##`.
- E. `tests/ptc-bench-v3.test.cjs`: 31 test. Caso noto scritto a mano per B01-B12 (deepStrictEqual) con sensibilita (oracolo alterato rilevato), piano (PILOT 72, CONFIRM 1200, offline 120, determinismo, una variante per blocco, B09 tre turni), metriche e confini di `decide`, dry-run, guardia di spesa con runner spia.
- Correzione in corso d'opera: due asserzioni dei test erano errate (soglia dati 10 e non 20; ordine chiavi metriche), corrette nel test, non nel codice.

## Anti-mutanti (aggiunta)
- `tests/ptc-bench-v3.test.cjs` ora 42 test. Nuovi: PRNG/hash (valori letterali; `mulberry32` coincide con la formula standard, nessun difetto), riferimento indipendente in BigInt per mulberry32 (3 seed x 5 valori), FNV-1a e `mix`; confini di `shuffle`; impronte (`hashStr` del JSON) congelate per B01-B12 e preset pilot (golden di regressione, non verificabili a mano); `percentile`, `variantStats`, `savings`, `bootstrapCI`, `report` (motivi null), `decide` (confini KEEP_NATIVE).
- Mutanti equivalenti (non uccisi, motivati): scenarios r.22 `seed|0` (seed gia intero, `|0` idempotente); r.47 `i>0` vs `i>=0` nello shuffle (scambio dell'indice 0 con se stesso, nessun effetto). Altri sopravvissuti del mutator NON rivalutati: serve un nuovo giro del mutator dell'orchestratore.
- Mancante: nessuna rilettura mutante per mutante di metrics r.20,24,39,53,67,68,86,96,102 e scenarios r.32,37,38,48,60,70,91,119,127,128,133-136; coperti solo indirettamente dai nuovi test.

## Seconda tornata anti-mutanti
- Nuovi test (47 totali): percentile non intero ([1,2,3,4] a 25/50, [4,3,2,1] a 75), pareggi B04/B09 con input in ordine inverso, soglia B09 esatta (value 50 escluso, 51 incluso), B11 al limite 20000 senza errore e 20001 con errore, SNAPSHOT congelato in profondita e TypeError in strict, taglia di default `sizes[0]`, B05 su 120 seed (solo il ciclo noto via chiusura transitiva, nessun arco interno extra, nessun target oltre m19).
- Equivalenti motivati: r.119 e r.231 `1->0` e `<-><=` (path e id sono unici, il ramo di uguaglianza non e raggiungibile).
- Mutator finale: metrics-v3 100% (73/73), scenarios-v3 96,6% (143/148). Residui r.119 e r.231 (equivalenti, motivati sopra) e r.136 `j<20 -> j<=20`: NON equivalente, perche in `edgeSet` j = i+1+ri(rng,3) raggiunge 20 per i=17..19 e j=20 non e mai dentro il ciclo (c<=19), quindi il mutante aggiunge archi `i>20` verso m20 inesistente. Lo uccide l'assert `idx(r) < n` del test 'B05: su 120 seed ...' (attesi circa 1 arco per seed): quel test e stato aggiunto prima di questa misura o dopo il suo ultimo giro, da riconfermare con un nuovo mutator.

## Esito
- `node .claude/routing/delivery.cjs check a2048d5d-9039-4b80-b86f-ce0384040833`: ok true, 3 file exit 0. Ricevuta: `C:\git\Caronte\.git\claude-routing-work\a2048d5d-9039-4b80-b86f-ce0384040833\test.json`.

## Non eseguito
- Pilota (72 righe) e Conferma (1200 righe): non eseguiti. Nessuna chiamata a modelli o API.
- Comando a pagamento NON eseguito: `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/ptc-bench.cjs v3 --live --preset pilot --budget-usd N --out <file>`.
- Runner live reale non implementato: va fornito in una fase successiva.
- Suite completa, crapper e mutator: non eseguiti (spettano all'orchestratore).

## File
- Produzione toccata: `tools/ptc-bench/scenarios-v3.cjs`, `tools/ptc-bench/metrics-v3.cjs`, `tools/ptc-bench/ptc-bench.cjs`.
- Doc: `docs/Caronte_PTC_Benchmark.md`. Test: `tests/ptc-bench-v3.test.cjs`.
- File di controllo e `tools/ptc-local/`: nessuno toccato.
