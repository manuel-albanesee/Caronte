# Handoff 15_probe_sandlock

- isolation.cjs: nuova `probeSandlock` (dopo `--version` esegue `sandlock check`, timeout 15 s, no shell, mai --allow-degraded; riga `Status:` assente o non SUPPORTED/OK/READY => blocked probe-fallito). `createSandlockAdapter` accetta `prefixArgs` e `hostPlatform` iniettabili. `probeBinary` invariata nel comportamento per mxc (parametro opzionale aggiunto).
- tests/isolation.test.cjs: 3 test con binario finto (node + script nella tmp di test): UNSUPPORTED, Status assente, SUPPORTED.
- Verifica: node --test tests/isolation.test.cjs tests/isolate-cli.test.cjs => 45 pass, 0 fail, 1 skipped.
