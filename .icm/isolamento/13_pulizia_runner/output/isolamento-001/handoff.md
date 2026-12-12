# 13_pulizia_runner handoff

- isolation.cjs, fake backend `run`: se `ctx.tmpDir` e assente, la cartella creata da minimalEnv viene rimossa in `finish` (exit, errore, timeout, cancel, output-limit) e nel ramo di errore dello spawn; se fornito non viene toccato.
- Test aggiunto in tests/isolation.test.cjs: TEMP privato inesistente dopo il run; TEMP esplicito ancora presente.
- `node --test tests/isolation.test.cjs`: 20 pass, 0 fail. `node --test tests/isolated-delivery.test.cjs`: 33 pass, 0 fail.
- Conteggio `caronte-*` in os.tmpdir() prima/dopo isolated-delivery: 43 / 43, differenza 0 (i 43 preesistono da esecuzioni precedenti, non rimossi).
