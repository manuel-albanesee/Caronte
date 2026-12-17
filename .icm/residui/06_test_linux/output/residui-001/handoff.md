# Handoff 06_test_linux

- tests/isolate-cli.test.cjs e tests/isolation-rollback.test.cjs: helper unico `fakeSandlock()` crea con mkdtemp (0700) un file `sandlock` 0700 con contenuto fisso; `{ bin, sha256 }` calcolato sul contenuto; cleanup in `process.on('exit')`.
- Sostituiti 3 usi di `process.execPath` come `bin` in isolate-cli (okBackend, C2, test pin percorso/sha) e 1 in rollback (okBackend). Restano `process.execPath` per spawnSync e PATH host (legittimi).
- Codice di produzione invariato.
