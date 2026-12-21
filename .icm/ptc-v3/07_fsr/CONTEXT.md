# 07_fsr - Indice delle ricette e integrazione FSR (P2.1)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 5 (P2.1, 5 esempi etichettati), sezione 8 (T23).
- `.icm/ptc-v3/06_ricette_strutturate/output/ptc-v3-001/handoff.md`.
- Contesto: FSR e un pacchetto Python esterno (`fsr-setup.cjs`, `fsr-mcp.cjs`, modulo `fastskillretrieval.agent_index`); i test non devono richiederlo.

## File modificabili
- Nuovi: `tools/ptc-local/recipe-index.cjs`, `tests/ptc-recipe-index.test.cjs`, `tests/fixtures/ptc-v3/recipe-queries.json`.
- Esistenti: `tools/ptc-local/recipes.cjs` (schede bilingui), `fsr-mcp.cjs` e `fsr-setup.cjs` alla root (solo per l'export verso FSR, se il piano di consegna di decisione-opus lo prevede), `docs/Caronte_PTC_Locale_Contratto.md` (resolver e fallback).
- Handoff: `.icm/ptc-v3/07_fsr/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. File di controllo: vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. Schede compatte bilingui (italiano e inglese) generate dal registro: id, revisione, descrizione, parole chiave, esempi negativi.
2. Resolver locale: filtro per autorizzazioni prima del ranking; fallback nativo (nessuna ricetta) se FSR manca, e lento oltre soglia, ha indice vecchio rispetto alla revisione del registro o restituisce un ID obsoleto (T23).
3. Corpus etichettato in `tests/fixtures/ptc-v3/recipe-queries.json`, diviso in sviluppo e verifica: italiano, inglese, negazioni, richieste senza ricetta, parafrasi della stessa richiesta nello stesso insieme; include i 5 esempi del piano.
4. Metriche offline: precisione, richiamo, falsi positivi, byte inseriti nel contesto; soglie minime asserite nel test sull'insieme di verifica.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/07_fsr/output/ptc-v3-001/handoff.md` con le metriche misurate.

## Verifica
`node --test --test-concurrency=1 tests/ptc-recipe-index.test.cjs`

## Criteri di accettazione
- T23 e i 5 esempi del piano verdi; fallback nativo in tutti i casi di degrado.
- Nessuna dipendenza da Python o rete nei test.
- La fixture non sta sotto `tools/ptc-local/`.
