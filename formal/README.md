# formal

Modelli formali del gate.

- `tla/`: modelli TLA+ (`Lifecycle.tla`, `ApplyBoundary.tla`), 27 configurazioni `.cfg` e `cases.json`, la tabella dei casi con exit atteso e marcatore (TLC 1.7.4).
- `lib/`, `z3/`: librerie e modelli SMT di altre fasi.

I modelli descrivono il protocollo voluto e da soli non provano il codice: la prova del codice arriva dai test che il gate cita.
Rinominare un test citato lo rende `assente` e il gate esce con exit 1.

Comandi, dalla radice del repository:

- `node tools/formal-tools/formal-tools.cjs install` installa gli strumenti.
- `node formal/gate.cjs` esegue il gate.

`.gitattributes` fissa `eol=lf` per tenere identici byte e sha dei modelli anche su Windows.
