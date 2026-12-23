# Evidenza: `install.cjs --ecc-full` fallisce con ENOTEMPTY su un progetto nuovo

Origine: prova del coordinatore del 2026-12-23, Linux, Node v22.24.0. Commit di base del repository: `ad2151fef648afdb95516b03d887feecba0b1d8a`.

## Osservato
- Installazione reale `node install.cjs <progetto> --ecc-full` in una directory temporanea con HOME nuova: exit 1 dopo 3 min 33 s, messaggio:

  ```text
  ENOTEMPTY: directory not empty, rename '<progetto>/.claude-routing-backups/repositories-sxgE9F/1' -> '<progetto>/.caronte/.headroom'
  ```

- Stessa prova su una copia del kit in cui il checkout viene unito voce per voce nella cartella esistente: exit 0 in 33 s, ECC, Headroom 0.44.0, FSR e RTK installati.

## Causa (lettura del codice)
- `install.cjs:238` esegue `ensureCaronteDir(root)` dopo la pianificazione e prima di `applyRepositories` (`install.cjs:256`).
- `.claude/routing/caronte-home.cjs` (`ensureCaronteDir`) crea `.caronte/.headroom/workspace` e `.caronte/.headroom/config`.
- `repository-setup.cjs:64` (`fs.renameSync(checkout, plan.folder)`) rinomina il checkout sopra una cartella non vuota: ENOTEMPTY.
- Alla riesecuzione la cartella esiste senza `.git`: `planRepository` (riga 28) chiama `inspect`, che lancia «Checkout Headroom non riconosciuto» (riga 19). L'installazione fallita non si ripara da sola.
- Il rollback attuale (riga 80) cancellerebbe l'intera cartella, compresi `workspace` e `config`.

## Decisione approvata dall'utente
L'utente ha autorizzato in chat («si») la correzione di `repository-setup.cjs` con un test di regressione e una catena ICM separata, prima del pilota. La scelta tecnica è descritta nel contratto [../01_unione/CONTEXT.md](../01_unione/CONTEXT.md).
