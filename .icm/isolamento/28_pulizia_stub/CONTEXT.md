# 28_pulizia_stub — tests/routing.test.cjs non lascia più cartelle nel TEMP

Difetto: `stubExecutable()` in `tests/routing.test.cjs` (riga ~29) crea con `fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-stub-'))` una cartella con `stub.cs` e `stub.exe` (solo Windows) e la memorizza in `stubFile`. Nessuno la rimuove: a ogni esecuzione resta una cartella `caronte-stub-*` in `os.tmpdir()`.

Compito (solo `tests/routing.test.cjs`):
1. Conserva la cartella dello stub in una variabile di modulo (es. `stubDir`) e rimuovila con `fs.rmSync(stubDir, { recursive: true, force: true })` nel `test.after` già presente (riga ~20), senza cambiare gli altri comportamenti. Gestisci il caso in cui lo stub non sia mai stato creato (macchine non Windows) e il caso `stubFile === null` (stub non eseguibile): la cartella va rimossa comunque.
2. Attenzione: i test che usano lo stub copiano `stubExecutable()` verso altri percorsi (`fs.copyFileSync`), quindi rimuoverlo solo a fine file è corretto; non rimuoverlo prima.
3. Non toccare altri file né altre asserzioni.

Prova di accettazione: prima e dopo `node --test tests/routing.test.cjs` elenca `os.tmpdir()` filtrando `caronte-stub-*`; dopo l'esecuzione non deve restare nessuna cartella nuova (rimuovi a mano con percorso letterale quelle preesistenti prima di misurare). Riporta nell'handoff il numero di cartelle prima/dopo.

Verifica: `node --test tests/routing.test.cjs` (nessun fallimento).
Handoff: `.icm/isolamento/28_pulizia_stub/output/isolamento-001/handoff.md`.
