# Handoff fase 19 - test consapevoli dell'host

File modificati (solo test): tests/isolated-delivery.test.cjs, tests/isolation-wiring.test.cjs.
- Helper sandlockUsable() (linux + `sandlock check` Status ok|supported|ready) in entrambi i file.
- isolated-delivery: nel blocco ALLOW_FAKE=1 il backend 'sandlock' e' atteso BLOCCATO solo se non usabile; mxc sempre. Nuovo test: con sandlock usabile esegue confinato (status 0, marker in cwd, scrittura fuori cwd assente, simulated != true, attested != false); altrimenti skip motivato.
- isolation-wiring: scenario 6a (ICM e delivery) con sandlock usabile asserisce esecuzione confinata (check ok, marker presente, file fuori cwd assente, ricevuta pass/ok); altrimenti asserzioni fail-closed invariate. 6b mxc invariato. Fixture accettano un percorso `outside` opzionale.
Windows: 120 test, 113 pass, 0 fail, 7 skip. Ramo Linux non eseguito qui: da verificare in WSL.
Nessuna modifica a codice di produzione. Nota: tests/isolation.test.cjs risultava gia' modificato prima di questo lavoro (non toccato).
