# 01_lean - prova Lean del registro budget (PR 20; P10; F07)

Run `.icm/formale-lean/run.json` (runId `formale-lean-001`). Comandi dalla root. Fase unica, nessuna dipendenza.
Fonte unica: `../input/decisione.md` (Scelte, Fuori dal modello, Esito gia emerso).

## Scopo
Lean 4, solo nucleo, nessun Mathlib, versione fissata in `formal/lean/lean-toolchain`. `Caronte/Budget.lean` modella il
registro, le transizioni e gli invarianti di `audit`; teorema principale `inv_run` per induzione su sequenze di qualunque
lunghezza, poi `admit_bound`, `suspended_denies`, `retry_idem`, `settle_within`, `unknown_holds`, `cancel_needs_proof`.
Nessun `sorry`, nessun assioma aggiunto; `Check.lean` stampa gli assiomi usati. `Caronte/Vectors.lean` stampa dal modello
provato vettori JSON fissi, al massimo 2000 passi, in `vectors.json`. `tests/budget-lean.test.cjs` ripete i vettori su
`.claude/routing/formal/budget.cjs` senza Lean, su Windows e Ubuntu. `formal/lean/check.cjs` e il solo comando della CI
(compilazione, assiomi, vettori). Job CI `lean` separato, solo Ubuntu, archivio di Lean con sha256 fissato; Lean non viene
distribuito ne chiesto all'utente.

## Chi scrive cosa
- implementazione-sonnet: `formal/lean/Caronte/Budget.lean`, `formal/lean/Caronte/Vectors.lean`, `formal/lean/Main.lean`,
  `formal/lean/Check.lean`, `formal/lean/lakefile.lean`, `formal/lean/lean-toolchain`, `formal/lean/lake-manifest.json`,
  `formal/lean/vectors.json`, `formal/lean/check.cjs`, `tests/budget-lean.test.cjs` (vettori su budget.cjs e casi di
  `check.cjs` senza Lean), `.github/workflows/tests.yml` (job `lean`), `.gitignore` (artefatti di build Lean),
  `formal/README.md`, `formal/properties.json` (F07), `docs/Caronte_Formale.md` (con i limiti fuori dal modello: messaggi
  doppi tra prenotazioni, scrittura su disco e lock, tempo di grazia, interi oltre 2^53, limite reale del provider),
  `docs/decisioni/prova-lean-registro-budget.md` (con l'esito gia emerso e il rimando alla PR 16),
  `previous-files.json` (hash precedenti dei file .claude modificati, se ne servono), handoff
  `output/formale-lean-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore: `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-lean/01_lean --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/budget-lean.test.cjs" --receipt .icm/formale-lean/01_lean formal/lean/check.cjs`.

## File esatti
Solo gli outputs del manifest. Unico input: `../input/decisione.md`. Unico file di codice misurato con crapper e mutator:
`formal/lean/check.cjs`; i file `.lean` li controlla il compilatore Lean nel job CI `lean`. Documentazione e configurazione
esenti da mutator. `.claude/routing/formal/budget.cjs` non e un output: se un vettore diverge, fermarsi e chiedere.

## Test mirati
`node --test tests/budget-lean.test.cjs`

## Criteri
Quelli di decisione.md: tutti i teoremi elencati provati senza `sorry` ne assiomi aggiunti; vettori stampati dal modello,
al massimo 2000 passi, ripetuti con esito identico su budget.cjs senza Lean; check.cjs fallisce se la compilazione, il
controllo degli assiomi o i vettori falliscono; job `lean` solo Ubuntu con sha256 fissato, test dei vettori nella matrice
Windows e Ubuntu; limiti fuori dal modello dichiarati nei documenti; CRAP < 10, mutanti e coppie dryer motivati.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-lean/01_lean --tests tests/budget-lean.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
