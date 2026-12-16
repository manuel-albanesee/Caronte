# Handoff 01_binari_fissati

- C1 (hostTool per git e taskkill, percorsi assoluti): isolation.cjs, isolated-delivery.cjs, isolate-cli.cjs. Test in tests/isolation.test.cjs.
- C2 (sandlock fissato in settings, enable/disable/status, binario-non-sicuro): isolate-cli.cjs. Test in tests/isolate-cli.test.cjs.
- C3 (adapter ricontrolla sha256; sandlock-non-fissato in isolated-delivery): isolation.cjs, isolated-delivery.cjs. Test in tests/isolation.test.cjs e tests/isolated-delivery.test.cjs.

Limiti: nessun sandlock reale, test con binari fittizi; il test POSIX del binario scrivibile e saltato su Windows; ho potuto eseguire solo il check mirato una volta.
