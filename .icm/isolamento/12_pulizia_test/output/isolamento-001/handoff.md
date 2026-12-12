# 12_pulizia_test handoff

- Conteggio `caronte-*` in os.tmpdir(): prima 0, dopo 0 (differenza 0), dopo `node --test` dei tre file (58 pass, 0 fail, 1 skipped). Prima della correzione ogni file lasciava cartelle (es. 2 `caronte-iso-tmp-*` dal solo wiring).
- Ogni file crea una radice unica (`caronte-*-root-*`) rimossa con `process.on('exit')` (e `test.after` in isolation.test.cjs). isolation.test.cjs reindirizza TMPDIR/TEMP/TMP alla radice; il wiring le passa ai figli tramite `cleanEnv`; fsr.test.cjs usa la radice in `temp()`.
- Modificati solo: tests/isolation.test.cjs, tests/isolation-wiring.test.cjs, tests/fsr.test.cjs.
