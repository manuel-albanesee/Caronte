# 12_matrice - Matrice T01-T30 e test differenziali (sezione 8)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 8 (matrice T01-T30, righe ~276-305; test differenziali).
- `.icm/ptc-v3/11_apprendimento/output/ptc-v3-001/handoff.md` e, per orientarsi, gli handoff delle fasi 01-11 (quali ID sono gia coperti e dove).

## File modificabili
- Nuovi: `tests/ptc-matrix.test.cjs`, `tests/ptc-differential.test.cjs`.
- Esistenti, solo per correggere un difetto rivelato da un caso della matrice o da un corpus differenziale (da riportare nell'handoff con causa e fase di origine): `tools/ptc-local/ptc-local.cjs`, `coverage.cjs`, `recipes.cjs`, `compile-recipe.cjs`, `grep-reduce.cjs`, `text-recipes.cjs`, `structured-recipes.cjs`, `js-deps.cjs`, `recipe-index.cjs`, `router.cjs`, `handles.cjs`, `cache.cjs`, `learn.cjs`, `ptc-mcp-server.cjs` (tutti sotto `tools/ptc-local/`).
- Handoff: `.icm/ptc-v3/12_matrice/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file e include solo i moduli effettivamente da correggere. I test di fase non sono modificabili qui: un difetto in un test di fase si riporta nell'handoff per la fase 15. Nessun file di controllo e necessario (vedi `.icm/ptc-v3/CONTROL_FILES.md`).

## Processo
1. `tests/ptc-matrix.test.cjs`: un caso per ciascun ID T01-T30, titolo che inizia con l'ID. Se un ID e gia coperto da un test di fase, il caso della matrice esegue comunque un controllo minimo indipendente. Un controllo finale fallisce se manca un ID.
2. Skip ammessi solo per privilegi mancanti (symlink, junction su Windows) con motivo nel messaggio di skip e nell'handoff; mai skip silenziosi.
3. `tests/ptc-differential.test.cjs`: 100 corpus generati con seed registrato; confronto tra piano v1, ricetta equivalente e oracolo calcolato dal generatore (indipendente da `applyOp`); proprieta: invarianza rispetto all'ordine dei file e a file irrilevanti, +1 su una riga duplicata. In caso di fallimento il messaggio riporta il seed.

## Output
- I file elencati in "File modificabili" che la fase crea o modifica (sempre i due test), e l'handoff `.icm/ptc-v3/12_matrice/output/ptc-v3-001/handoff.md` con la tabella ID -> test e gli skip.

## Verifica
`node --test --test-concurrency=1 tests/ptc-matrix.test.cjs tests/ptc-differential.test.cjs`

## Criteri di accettazione
- 30 ID presenti, controllo di completezza della matrice attivo.
- 100 corpus deterministici, oracolo senza dipendenze dal runner.
- Fixture in directory temporanee.
