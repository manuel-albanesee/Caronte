# M04.02 — routing legacy, parziale

Base `a9e878e`. Solo test e fixture; nessuna modifica al codice di produzione. Esecuzione Linux locale. Il processo hook della fixture simula l'autorizzazione host per un elenco esplicito di nomi al fine di raggiungere la policy; non esegue PTC, FSR, provider web o azioni protette. La classificazione degli effetti rimane invariata. I casi che usano il guard reale verificano separatamente il diniego PTC e WebSearch senza host attendibile; `tests/formal-effects.test.cjs` verifica il guard. La fixture non rappresenta un host attendibile, un'autorizzazione reale o una prova E2E.

La suite identica `node --test tests/ptc-mcp-policy.test.cjs tests/ptc-run-policy.test.cjs tests/web-rule.test.cjs tests/routing.test.cjs tests/isolation-enforce.test.cjs` ha registrato prima 119 test: 102 pass, 15 fail, 2 skip; dopo 121 test: 114 pass, 5 fail, 2 skip. I due test aggiunti controllano il guard reale. I cinque fallimenti restanti sono in `tests/routing.test.cjs`: due scenari ECC completo e tre scenari delegato/test impattati; non sono stati nascosti o dichiarati corretti. Gli skip originari sono descritti nei log. `ptc-run-policy.test.cjs` non richiedeva correzioni.

La suite `node --test tests/ptc-mcp-policy.test.cjs tests/ptc-run-policy.test.cjs tests/web-rule.test.cjs tests/isolation-enforce.test.cjs tests/formal-effects.test.cjs` ha 53 pass, 0 fail, 0 skip. Le chiamate ECC a nomi MCP sconosciuti e shell senza host attendibile restano negate, anche senza isolamento. I test di policy con host simulato non riclassificano tali chiamate come sicure e non avviano provider.

Restano pendenti gli scenari ECC completo nel routing, il test reale host end-to-end, Windows e la suite/CI complessiva. Nessun deploy, push, promozione o review.
