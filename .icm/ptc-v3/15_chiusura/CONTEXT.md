# 15_chiusura - Regressione del perimetro PTC e checklist

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 10 (checklist conclusiva).
- `.icm/ptc-v3/14_distribuzione/output/ptc-v3-001/handoff.md` e gli handoff delle fasi precedenti per le evidenze.

## File modificabili
- Solo correzioni puntuali di regressioni, riportate nell'handoff con causa e fase di origine, e solo nei file elencati negli `outputs` della fase nel manifest. Nessuna nuova funzionalita.
- Codice: tutti i moduli di `tools/ptc-local/` (`ptc-local.cjs`, `coverage.cjs`, `recipes.cjs`, `compile-recipe.cjs`, `grep-reduce.cjs`, `text-recipes.cjs`, `structured-recipes.cjs`, `js-deps.cjs`, `recipe-index.cjs`, `router.cjs`, `handles.cjs`, `cache.cjs`, `learn.cjs`, `ptc-mcp-server.cjs`, `token-usage.cjs`) e di `tools/ptc-bench/` (`scenarios-v3.cjs`, `metrics-v3.cjs`, `ptc-bench.cjs`); `install.cjs`, `previous-files.json`.
- Test: i 33 file del verify (compreso `tests/ptc-poc.test.cjs`); una correzione a un test non indebolisce le asserzioni e va motivata nell'handoff.
- Documentazione: `CLAUDE.md`, `.claude/skills/ptc-locale/SKILL.md`, `docs/Caronte_PTC_Locale_Contratto.md`, `docs/Caronte_PTC_Ricette.md`, `docs/Caronte_PTC_Default.md`, `docs/Caronte_PTC_Benchmark.md`.
- Handoff: `.icm/ptc-v3/15_chiusura/output/ptc-v3-001/handoff.md`.
- Questo elenco coincide con gli `outputs` della fase nel manifest; il piano di consegna elenca solo i file effettivamente da correggere tra questi. Una regressione che richiede un file di controllo si riporta come voce aperta e segue `.icm/ptc-v3/CONTROL_FILES.md` (la esegue il coordinatore).

## Processo
1. Eseguire il verify: tutti i test del run e i test PTC preesistenti, piu `tests/protocol-opus-rule.test.cjs`.
2. Compilare la checklist della sezione 10 con un riferimento all'evidenza (test, handoff, misura) per ogni voce.
3. Matrice degli ambienti: Windows con la versione di Node in uso (eseguito); Linux, Node 24 e junction senza privilegi dichiarati come copertura residua se non disponibili.
4. Voci rinviate fuori dal run: benchmark Pilota (72) e Conferma (>= 1.200) che richiedono abilitazione e budget dell'utente; promozione del router oltre l'osservazione; persistenza della cache.

## Output
- Le eventuali correzioni puntuali nei file elencati in "File modificabili", e l'handoff `.icm/ptc-v3/15_chiusura/output/ptc-v3-001/handoff.md` con checklist, matrice degli ambienti, voci rinviate ed esito della regressione.

## Verifica
`node --test --test-concurrency=1` sui 33 file di test elencati nel manifest (tutti i test PTC del run e preesistenti, `tests/protocol-opus-rule.test.cjs`), timeout 600000 ms.

## Criteri di accettazione
- Tutti i test elencati verdi.
- Checklist completa, senza voci dichiarate eseguite senza evidenza.
- La suite completa del repository resta a carico dell'orchestratore dopo la revisione.
