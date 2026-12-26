# 03_strumenti - installatore con impronta di TLC e Z3

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0` (base della ricevuta
di qualità). Nessuna precondizione. Comandi dalla root. Resto: `input/decisione.md` D1, D9, D13, API righe 36-44.

## Obiettivo
`tools/formal-tools/zip.cjs` (estrattore zip puro) e `tools/formal-tools/formal-tools.cjs`
(`install|check|path [--json]`) che scaricano con curl tla2tools 1.7.4 e Z3 4.13.3, verificano lo sha256
prima di aprire, scrivono in modo atomico e spiegano con chiarezza Java assente o vecchio.

## API (testo esatto in decisione.md righe 37-44)
- zip.cjs: `readEntries(buf) -> [{name, method, compressedSize, size, offset, crc32}]` dalla directory
  centrale; `extract(buf, entry) -> Buffer` (metodo 0 e 8 con `zlib.inflateRawSync`); errori
  `zip non valido: EOCD assente`, `zip64 non supportato`, `metodo zip non supportato: <n>`, `dimensione errata per <name>`.
- formal-tools.cjs esporta `TLA` {version '1.7.4', url, sha256} e `Z3` {version '4.13.3', assets} con chiavi
  `linux-x64`, `linux-arm64`, `darwin-x64`, `darwin-arm64`, `win32-x64`, `win32-arm64`; ogni asset
  `{file, sha256}` (+ `glibc` '2.35'/'2.34' su linux), `file` = nome dello zip di `input/fatti.md` righe 14-19,
  url `https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/<file>`.
- Pure: `toolsRoot(env, home)` (`env.CARONTE_FORMAL_TOOLS` oppure `path.join(home,'.caronte','formal-tools')`);
  `assetFor(platform, arch, glibc)` restituisce l'asset di `Z3.assets` (errori esatti `piattaforma non coperta: <p>-<a>`,
  `glibc <v> troppo vecchia: serve >= <min>`); `parseJavaVersion(text) -> number|null`; `javaCommand(env, exists, platform)`.
- Con dipendenze iniettate {root, platform, arch, glibc, download, run, assets, env}: `install`, `check -> {ok, tools, errors}`,
  `resolve -> {java, jar, z3}`; manifest.json come decisione.md riga 43.
- CLI: exit 0 ok, 1 strumento o Java o piattaforma o download, 2 uso errato (comando ignoto). Messaggi riga 44.

## Scelte confermate
- `require.main === module` per la CLI; nessuna rete né Java nei test (D13): download e run finti, zip
  costruito nel test (stored e deflated con CRC corretto). Root temporanee in `os.tmpdir()`.
- Da uno zip Z3 si estraggono solo `bin/z3` o, su win32, `bin/z3.exe` e `bin/*.dll` (D9).
- D1: aggiungere a `tests/kit-extra-assets.test.cjs` un test che `kitAsset` di `formal/gate.cjs`,
  `formal/properties.json`, `tools/formal-tools/formal-tools.cjs`, `tools/formal-tools/zip.cjs` è false
  (install.cjs già li esclude: non modificarlo; se servisse, BLOCCATO).

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD. L'orchestratore produce `output/quality.json` e
`output/review.json` (crapper, dryer, mutator su zip.cjs e formal-tools.cjs con `tests/formal-tools.test.cjs`).

## File esatti
Leggere solo: `input/decisione.md` righe 6, 14, 18, 36-44, 87-88; `input/fatti.md` righe 11-21;
`install.cjs` righe 20-40 (kitAsset); `tools/ub-quality/ub-quality.cjs` righe 20-30 (stile toolsDir);
`tests/kit-extra-assets.test.cjs` righe 1-30.
Scrivere: `tools/formal-tools/formal-tools.cjs`, `tools/formal-tools/zip.cjs`, `tests/formal-tools.test.cjs`,
`tests/kit-extra-assets.test.cjs` (solo il test nuovo), handoff
`.icm/formale-gate/03_strumenti/output/formale-gate-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## Test da scrivere
Elenco in decisione.md riga 87: sei piattaforme, freebsd, glibc 2.31, Java 8/21 e riga `Picked up JAVA_TOOL_OPTIONS`,
Java assente e vecchio, JAVA_HOME e `.exe`, toolsRoot, install ok / sha errato (file parziale rimosso) /
download fallito / seconda esecuzione senza download, binario alterato rilevato da check, zip senza EOCD,
metodo 99, stored e deflated, CLI con comando ignoto exit 2.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; export e costanti come sopra con gli sha di fatti.md; messaggi di assetFor esatti;
  `parseJavaVersion` 8, 21, null; toolsRoot; kitAsset false sui quattro percorsi; CLI `ignoto` exit 2;
- `node --test --test-reporter=tap tests/formal-tools.test.cjs tests/kit-extra-assets.test.cjs`: exit 0, fail 0,
  skipped 0, pass >= 20;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-gate/03_strumenti --tests tests/formal-tools.test.cjs`.

## Casi limite
Windows: `curl.exe`, `windowsHide`, nessuna shell, rename ritentato 3 volte su EPERM/EBUSY, chmod solo POSIX.

## Criterio di arresto
Fermarsi quando i test mirati passano; il check di qualità lo lancia l'orchestratore (verify:
`node -e "const s=require('./.icm/formale-gate/run.json').stages[2];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
