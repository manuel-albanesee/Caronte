# formal

Modelli formali del gate.

- `tla/`: modelli TLA+ (`Lifecycle.tla`, `ApplyBoundary.tla`), 27 configurazioni `.cfg` e `cases.json`, la tabella dei casi con exit atteso e marcatore (TLC 1.7.4).
- `lib/`, `z3/`: librerie e modelli SMT di altre fasi.

- `lean/`: prova Lean 4 del registro del budget, per sequenze di qualunque lunghezza. Non serve per usare Caronte né per il gate.

I modelli descrivono il protocollo voluto e da soli non provano il codice: la prova del codice arriva dai test che il gate cita.
Rinominare un test citato lo rende `assente` e il gate esce con exit 1.

Comandi, dalla radice del repository:

- `node tools/formal-tools/formal-tools.cjs install` installa gli strumenti.
- `node formal/gate.cjs` esegue il gate.

## Prova Lean

- `lean/Caronte/Budget.lean` contiene il modello e i teoremi; `lean/Check.lean` elenca i teoremi controllati.
- `lean/vectors.json` contiene passi con il risultato del modello: `tests/budget-lean.test.cjs` li ripete sul codice vero.
- `node formal/lean/check.cjs` compila la prova, controlla gli assiomi e confronta i vettori. Richiede Lean nella versione scritta in `lean/lean-toolchain`. In CI lo fa il job `lean`.
- Dopo una modifica al modello: `lake exe vettori > vectors.json` da `formal/lean`.

`.gitattributes` fissa `eol=lf` per tenere identici byte e sha dei modelli anche su Windows.
