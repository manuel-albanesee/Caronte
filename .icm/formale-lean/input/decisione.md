# Decisione PR 20 (P10; F07): prova Lean del registro budget

Decisione di decisione-opus.

## Scelte
- Lean 4, solo nucleo, nessun Mathlib. Versione fissata in `formal/lean/lean-toolchain`.
- `Caronte/Budget.lean`: modello del registro, transizioni e invarianti di `audit`. Teorema principale `inv_run` per
  induzione su sequenze di qualunque lunghezza; poi `admit_bound`, `suspended_denies`, `retry_idem`, `settle_within`,
  `unknown_holds`, `cancel_needs_proof`.
- Nessun `sorry`, nessun assioma aggiunto. `Check.lean` stampa gli assiomi usati.
- `Caronte/Vectors.lean`: vettori JSON fissi stampati dal modello provato, al massimo 2000 passi, in `vectors.json`.
- `tests/budget-lean.test.cjs` ripete i vettori su `budget.cjs` senza Lean, su Windows e Ubuntu.
- `formal/lean/check.cjs`: un solo comando per la CI (compilazione, assiomi, vettori).
- Job CI `lean` separato, solo Ubuntu, archivio di Lean con sha256 fissato. Lean non viene distribuito né chiesto all'utente.

## Fuori dal modello, da dichiarare nei documenti
Messaggi doppi tra prenotazioni, scrittura su disco e lock, tempo di grazia, interi oltre 2^53, limite reale del provider.

## Esito già emerso
Il modello ha trovato un caso in cui l'adozione di un consumo toglieva la sospensione con il totale ancora oltre il
limite. La correzione sta nella PR 16, con il suo test.
