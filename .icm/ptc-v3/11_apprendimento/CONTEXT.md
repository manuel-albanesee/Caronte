# 11_apprendimento - Candidati da firme strutturali (P4)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 7 (P4: 20 esecuzioni in almeno 3 sessioni, nessuna esecuzione di codice generato), sezione 8 (T27).
- `.icm/ptc-v3/input/analisi-integrale-estratto.md`: ottimizzazione adattiva solo con revisione versionata.
- `.icm/ptc-v3/10_cache/output/ptc-v3-001/handoff.md`.

## File modificabili
- Nuovi: `tools/ptc-local/learn.cjs`, `tests/ptc-learn.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-local.cjs` (solo il punto di lettura della telemetria di 03), `docs/Caronte_PTC_Locale_Contratto.md` (sezione sui candidati e sulla revisione versionata).
- Handoff: `.icm/ptc-v3/11_apprendimento/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file. `tools/ptc-local/recipes.cjs` e `tools/ptc-local/recipe-index.cjs` non sono modificabili: T27 li richiede invariati byte per byte. Nessun file di controllo e necessario (vedi `.icm/ptc-v3/CONTROL_FILES.md`).

## Processo
1. Firma strutturale di un piano: sequenza di operatori e tipi di argomenti, senza letterali, percorsi o testo.
2. Esclusione di tentativi falliti e retry.
3. Candidato proposto dopo 20 esecuzioni riuscite con la stessa firma in almeno 3 sessioni distinte; sotto soglia nessun candidato.
4. Nessuna esecuzione di codice generato, nessuna promozione automatica: il candidato e una proposta che passa da revisione versionata con possibilita di ripristino. Un candidato che fallisce un caso noto lascia registro e indice invariati (T27).

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, e l'handoff `.icm/ptc-v3/11_apprendimento/output/ptc-v3-001/handoff.md`.

## Verifica
`node --test --test-concurrency=1 tests/ptc-learn.test.cjs`

## Criteri di accettazione
- Confini 19/20 esecuzioni e 2/3 sessioni testati.
- La firma non contiene stringhe sentinella presenti negli argomenti.
- T27 coperto; registro e indice confrontati byte per byte prima e dopo.
