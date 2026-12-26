# Handoff 03_strumenti

## Esito
Consegnati `tools/formal-tools/zip.cjs` e `tools/formal-tools/formal-tools.cjs`, test in `tests/formal-tools.test.cjs`,
test D1 aggiunto in `tests/kit-extra-assets.test.cjs`. `install.cjs` non modificato.
Test mirati (formal-tools + kit-extra-assets): 37 pass, 0 fail, 0 skipped. Prova reale con `CARONTE_FORMAL_TOOLS=/tmp/ft`: install exit 0 (download reali,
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
- Rifinitura: `runInstall` e `runCheck` condividono `checkedOrThrow` (check, errore se non ok).
- Test isolati dalla home con `CARONTE_FORMAL_TOOLS`; `context` unisce i default con le opzioni passate;
  `renameRetry` attende tra i tentativi (sleep iniettabile).
- `kitCopy` (kit-extra-assets) copia per contenuto (`copyContent`, nessun symlink): A13 non scrive più nel
  vero `tools/ub-quality/ub-quality.cjs` nemmeno con radice a symlink (verificato: sha originale invariato).
- glibc ignota (null) non blocca la scelta dell'asset.

## Qualità (orchestratore)
Dryer: 3 coppie toccate, 3 motivate, 101 non toccate, log 5971f4d50f0a
- Coppie cd7286c19728, 02698404253e, b63a08a2183e: helper tmp locale di tre righe, uguale in altri file di test del kit; estrarlo toccherebbe test fuori dal perimetro.
- Crapper sotto 10, mutator senza sopravvissuti.
