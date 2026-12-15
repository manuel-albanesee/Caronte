# Handoff fase 24 - rete nucleo

## Codice
- isolation.cjs: `validateNetAllow` (max 8 voci, `host:porta`, host DNS o IPv4, porta 1..65535; vietati `*`, spazi, schemi, percorsi, vuote, duplicate, 0.0.0.0, prefisso `-`) -> `spec-non-valida`. `buildSandlockArgv` emette `--net-allow <voce>` solo con netAllow non vuoto, prima di `--`; mai `--allow-degraded`. Fake e mxc: `blocked({category:'rete-non-supportata'})` se netAllow e presente.
- isolated-delivery.cjs: `opts.netAllow` inoltrato nella spec di `confinedSpawnSync`.
- Test: 3 unit in tests/isolation.test.cjs, 1 reale gated (Linux + sandlock check OK; non parte su Windows), 1 in tests/isolated-delivery.test.cjs.

## Misure WSL (eseguite dal coordinatore, sandlock 0.9.2)
- Sintassi: `--net-allow host:port[,port]`, IP o nome host (127.0.0.1:P, localhost:P).
- Senza --net-allow: EACCES. Con --net-allow=P: la connessione a P riesce.
- Verso una porta non consentita l errore e ECONNREFUSED (non EACCES/EPERM) anche con listener attivo; il test accetta ECONNREFUSED solo in quel caso, con controllo positivo fuori sandbox.
- Il DNS di un nome host (example.com) funziona dentro il sandbox.

## Verifica
`delivery check` ha risposto "Nessun test mirato autorizzato per questo piano" (nessuna ricevuta). Eseguito a mano `node --test` sui due file: 76 pass, 0 fail, 8 skipped.
