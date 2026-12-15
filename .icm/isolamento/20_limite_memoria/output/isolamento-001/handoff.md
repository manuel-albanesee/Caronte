# Handoff 20_limite_memoria
- isolation.cjs: costanti SANDLOCK_DEFAULT_MEMORY_MB=4096 e SANDLOCK_MAX_MEMORY_MB=16384; buildSandlockArgv usa il default 4096, accetta spec.memoryMb intero 1..16384, altrimenti spec-non-valida.
- tests/isolation.test.cjs: nuovi test su default 4096M, override 2048, valori non validi (99999, 16385, -1, 1.5, '4096'), argv con `--test <file>`.
- tests/isolated-delivery.test.cjs: il ciclo senza ALLOW_FAKE esclude 'sandlock' se sandlockUsable(); titolo aggiornato.
- Verifica: node --test dei 4 file su Windows: 115 pass, 0 fail, 7 skip (integrazioni reali). Suite completa e WSL non eseguite.
