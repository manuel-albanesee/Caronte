# Handoff 03_strumenti

## Esito
Consegnati `tools/formal-tools/zip.cjs` e `tools/formal-tools/formal-tools.cjs`, test in `tests/formal-tools.test.cjs`,
test D1 aggiunto in `tests/kit-extra-assets.test.cjs`. `install.cjs` non modificato.
Test mirati: 25 pass, 0 fail, 0 skipped. Prova reale con `CARONTE_FORMAL_TOOLS=/tmp/ft`: install exit 0 (download reali,
sha verificati), check exit 0. Crapper, mutator e check ICM non eseguiti (compito dell'orchestratore).

## Log azioni e motivi
- zip.cjs: funzioni piccole (findEocd, readCentral, rawData); header locale validato per non leggere offset sporchi.
- formal-tools.cjs: logica pura separata (assetFor, parseJavaVersion, javaCommand, pickEntries, compareVersions);
  effetti dietro `context(opts)` con download/run/fs iniettabili. `assetFor` accetta un quarto parametro opzionale `assets`;
  `install` accetta `tla` opzionale per test senza rete (il default resta la costante TLA).
- Gli asset Z3 sono `{file, sha256[, glibc]}`; l'url si deriva dal nome file.
- Idempotenza: jar riscaricato solo se lo sha non coincide; Z3 solo se manifest, asset e sha del binario non coincidono.
- `install` CLI esegue anche `check` e fallisce (exit 1) con Java assente o vecchio, con il messaggio chiaro.
- Estratti solo `bin/z3` (win32: `bin/z3.exe` e `bin/*.dll`); rename ritentato 3 volte su EPERM/EBUSY; chmod 755 solo POSIX.
- glibc ignota (null) non blocca la scelta dell'asset.

Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log 000000000000
