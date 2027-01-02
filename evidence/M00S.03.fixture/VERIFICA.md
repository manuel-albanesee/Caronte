# M00S.03 — fixture del doctor e recupero

Il workspace temporaneo dei test del doctor copia anche `.claude/routing/state.cjs`, dipendenza del modulo formale. La modifica riprende la correzione già presente nel commit `e966b80e530656be7734b0b8e3fe43708c68a387`; non cambia il codice del doctor né le ricevute storiche.

Con Node 24.24.0, archivi reali TLA+ e Z3 e installazione Z3 dedicata, il comando seguente passa 36 test su 36 senza skip:

```sh
CARONTE_BOOTSTRAP_ASSET_DIR=<directory-archivi> CARONTE_REAL_Z3_TOOLS=<installazione-formal-tools> node --test --test-reporter=tap tests/formal-doctor.test.cjs tests/formal-bootstrap.test.cjs tests/formal-real-solver-recovery.test.cjs tests/formal-icm-verify.test.cjs
```

Il lint del file modificato rispetto al genitore `1e40f41` non riporta rilievi nuovi. La verifica ICM locale con Docker è differita esplicitamente e non è stata rieseguita. Il blocco lint CI sugli snapshot firmati resta descritto in `LINT-STORICO.md`; questa verifica non lo risolve.
