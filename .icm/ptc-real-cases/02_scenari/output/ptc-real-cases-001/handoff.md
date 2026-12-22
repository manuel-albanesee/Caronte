# Handoff 02_scenari (ptc-real-cases-001)

## Log (Keep a Log)

### Added
- `tools/ptc-bench/real-cases.cjs`: `FIXED_COMMIT`, `CASE_IDS`, `writeCopy(root, repo?, commit?)` (git archive | tar con pathspec `:(exclude)` per `.icm/ptc-bench*`, `.icm/ptc-recipes-desc`, `.icm/ptc-real-cases`, `docs/*Benchmark*`), `oracleFor(id, root)` con soli `fs`, `git ls-files` e `icm.cjs` della copia per R1. Funzioni piccole, un oracolo per caso.
- `live-v3.cjs`: suite `reali` (`--suite`, `planLive(seed, suite)`, prompt R1-R5, `setupProject` con `writeCopy` e `expected = oracleFor`, `meta.suite`, `runId` `ptc-real-cases-001`, `check-results` con `expected` uniforme per caso, `summaryLines` con gli id della suite).
- `tests/ptc-bench-real-cases.test.cjs`: fixture in mkdtemp con repository git finto (radice e commit iniettabili in `writeCopy`).

### Changed
- `buildRow` accetta `expected` opzionale: i risultati sintetici restano identici (nessun campo `suite` ne `expected`), piano default 24 righe.

### Motivi
- Radice e commit iniettabili perche il mutator gira su una copia a symlink senza `.git`.
- `expected` calcolato dopo l'installazione del kit, come da contratto: se l'installazione modifica i file contati, A e C possono divergere (lo rileva `check-results`).

### Mutanti equivalenti (frontmatter)
- `end < 0` -> `end <= 0`: `indexOf('---', 1)` restituisce -1 o un indice >= 1, mai 0.
- `0` -> `1` nel confronto con `end` (`end < 1`): stessa equivalenza, `indexOf` da 1 restituisce -1 o >= 1.
- `lines[0] !== '---'` e `slice(1, end)`: coperti dai test su frontmatter assente e non chiuso.

## Non verificato (nessuna shell nel worker)
Test e verify non eseguiti da me: dimensione della copia e estratti degli oracoli sulla copia reale non misurati; li produce l'orchestratore.

## Forme (ordine delle chiavi)
- R1 `{runId,next,stages:[{id,ok}]}`; R2 `[{path,righe}]` con righe>0; R3 `{install.cjs:{kitAsset,snapshotAt,previous-files},auto-update.cjs:{...}}`; R4 `[{file,name,model}]`; R5 `[{path,bytes,righe}]` (caso di controllo).

## Note
- Quinta esclusione, oltre il contratto: `tools/ptc-local`. La copia di 504c0903 contiene la PTC vecchia e `install.cjs` rifiuta "Conflitto, file personalizzato: tools/ptc-local/compile-recipe.cjs"; il kit corrente la reinstalla.
- Sesta esclusione: `CLAUDE.md`. `install.cjs` rifiuta il file della copia ("Blocco routing personalizzato"); l'installer lo ricrea.
- Esclusioni: la copia non contiene risposte (benchmark, ricette, run reali). R2 conta le righe `.cjs` tracciate che contengono `isolationStrict` o `CARONTE_ISOLATION`, sull'intera copia compreso il kit installato.
