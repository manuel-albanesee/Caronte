# 13_bench - Benchmark v3 offline (sezione 9)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 9 (varianti A-E, scenari B01-B12, metriche, bootstrap, volumi Offline/Pilota/Conferma, nessun modello reale nella CI).
- `.icm/ptc-v3/12_matrice/output/ptc-v3-001/handoff.md`.
- Codice: `tools/ptc-bench/ptc-bench.cjs` e `tests/ptc-bench.test.cjs` (struttura esistente).

## File modificabili
- Nuovi: `tools/ptc-bench/scenarios-v3.cjs`, `tools/ptc-bench/metrics-v3.cjs`, `tests/ptc-bench-v3.test.cjs`.
- Esistenti: `tools/ptc-bench/ptc-bench.cjs` (opzione per le varianti v3 e dry-run), `docs/Caronte_PTC_Benchmark.md` solo per aggiungere una sezione sul protocollo v3 senza alterare il report storico, `tests/ptc-bench.test.cjs` (adeguamento alle nuove opzioni senza indebolire le asserzioni esistenti), `tests/ptc-bench-doc.test.cjs` (se la nuova sezione del documento richiede un controllo).
- Handoff: `.icm/ptc-v3/13_bench/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. Nessun file di controllo e necessario (vedi `.icm/ptc-v3/CONTROL_FILES.md`).

## Processo
1. `scenarios-v3.cjs`: B01-B12 con generatori e oracoli indipendenti dal runner; B12 su snapshot sintetico congelato.
2. Varianti A-E con randomizzazione per blocco e seed.
3. `metrics-v3.cjs`: accuratezza, costo per successo, risparmio, tasso di retry, bootstrap a blocchi con seed fisso, gestione dei denominatori nulli, tabella delle decisioni del piano.
4. Dry-run offline che produce il piano delle esecuzioni e le metriche su risultati simulati.
5. Esecuzione con modello reale solo con abilitazione esplicita (variabile d'ambiente) e budget; senza entrambi il comando rifiuta. Mai nei test.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/13_bench/output/ptc-v3-001/handoff.md` con il comando per l'esecuzione a pagamento (non eseguita).

## Verifica
`node --test --test-concurrency=1 tests/ptc-bench-v3.test.cjs tests/ptc-bench.test.cjs`

## Criteri di accettazione
- 12 scenari e 5 varianti presenti; oracoli verificati su casi noti.
- Bootstrap deterministico con seed; denominatori nulli senza NaN nei report.
- Il test verifica che senza abilitazione e budget nessuna chiamata a modelli reali parta.
- Pilota (72) e Conferma (>= 1.200) non eseguiti in questo run.
