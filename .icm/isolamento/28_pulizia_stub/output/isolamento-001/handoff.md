# 28_pulizia_stub — handoff isolamento-001

Modifica: `tests/routing.test.cjs`
- aggiunta `let stubDir;` accanto a `stubFile`;
- `stubExecutable()` salva in `stubDir` la cartella `caronte-stub-*` appena creata;
- `test.after` di modulo rimuove `stubDir` con `fs.rmSync(..., { recursive: true, force: true })`, solo se valorizzata (macchine non Windows: nessuno stub creato, nessun errore). Il caso `stubFile === null` è coperto perché la cartella è salvata prima del controllo di eseguibilità.
- Nessun'altra asserzione o comportamento modificato.

Misura `caronte-stub-*` in os.tmpdir():
- prima dell'esecuzione: 0 (nessuna cartella preesistente da rimuovere)
- dopo `node --test tests/routing.test.cjs`: 0

Esito test: `node --test tests/routing.test.cjs` exit 0, tests 78, pass 78, fail 0, skipped 0.

Suite completa: non eseguita (riservata all'orchestratore).
