# Handoff 10_test_sandlock_reale
- c1: tests/isolated-delivery.test.cjs, test sandlock utilizzabile: helper pinSandlock scrive nel progetto temporaneo .claude/settings.local.json con CARONTE_ISOLATION_SANDLOCK_BIN (percorso realpath risolto dal PATH) e CARONTE_ISOLATION_SANDLOCK_SHA256; passato come projectDir.
- c2: tests/isolation-wiring.test.cjs, rami 6a ICM e delivery: stesso helper su fx.dir (gia CLAUDE_PROJECT_DIR via cleanEnv).
- Codice di produzione invariato; su host senza sandlock i test restano saltati.
