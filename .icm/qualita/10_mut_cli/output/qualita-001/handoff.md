# Handoff 10_mut_cli

## Azioni
- Creato `tests/mutants-cli.test.cjs` (helper copiati, gira da solo con node:test). Fixture in mkdtemp con realpathSync.native; skip con motivo esplicito per cio che richiede POSIX (win32/darwin).
- Nessun altro file modificato. `isolate-cli.cjs` e `tests/isolate-cli.test.cjs` intatti.
- ATTENZIONE: i test NON sono stati eseguiti prima del check (hook del worker: solo il comando di check). Le regex sui messaggi sono scritte dal sorgente letto e non confermate da esecuzione.

## Righe coperte (riga mutante -> test)
- 47: probe sandlock senza backends, PATH vuoto -> 78 backend-mancante.
- 78/79, 222, 225, 247, 254: controllo binario sandlock (uid fidato, win32 salta i controlli, proprietario non fidato, sticky root su cartella accettato e sul binario rifiutato, stat che lancia con/senza code).
- 101, 112, 116: parseFlags (flag senza valore, duplicati, `--allow-simulated=1`, `status extra`).
- 142, 150: settings/env non oggetto -> exit 1.
- 169, 175: enable conserva chiavi altrui, backup con manifest mode 0o077 (skip win32).
- 195-200, 291, 298-300, 305: status con settings scritti a mano.
- 206: cartelle RepoCase vs repocase (skip win32/darwin).
- 329, 332: probe con fake, con/senza allow-simulated, backend dai settings.
- 261, 266, 271, 277: runAttested e probe fallito (category/detail/next, ok:false, factory che lancia, backend sconosciuto).
- 383, 384, 391: adapter sandlock con bin/sha mancanti o non validi -> 78 senza scritture.
- 409: binario alterato conserva FOO e altro.
- 429, 430: report enable con nota di attestazione/simulato.
- 460: disable senza chiavi, senza env, senza file, con chiavi.
- 479-488: spec ENOENT, directory, non JSON, limite 65536/65537, non oggetto, chiave extra.
- 494, 501, 505: args, timeoutMs ai limiti.
- 561: run senza isolamento o backend -> 78.
- 571, 572: env di esecuzione minimale.
- 582, 585, 586: finishRun.
- 608, 614, 621, 622: sandbox-profile (positional, input/output annidati, tmp rimosso, --out esplicito).
- 633, 649: help e sottocomando sconosciuto.

## Equivalenti motivati
- 178: `rmSync force:true->false` su tmp inesistente/esistente non osservabile.
- 175 `typeof mutate === 'function'`: non distinguibile senza race, probabile equivalente.
- 508 foldCase: equivalente fuori da Windows.
- 78/79/225 fallback `process.getuid`: raggiungibile solo senza getuid iniettato.
- 622 rilancio errori senza category: non innescabile senza stub.

## Aggiornamento dopo il mutator WSL (236/245 uccisi)
- Equivalenti: 78, 175, 178, 225, 508, 621, 622 (motivi sopra; 621 coerente con la rimozione del tmp, non osservabile).
- 479 `e.code || e.message` -> `&&`: il test ora richiede `spec illeggibile: ENOENT` a fine riga e vieta `ENOENT:` (il messaggio errno completo).
- 384 `adapter && typeof adapter.sha256 === 'string'` -> `||`: equivalente osservabile. sandlockFields non e esportata; da main() adapter e sempre un oggetto (un null farebbe fallire prima il probe). Con sha non stringa il mutante passa undefined/numero a sandlockPinProblem, che blocca comunque con lo stesso 78 binario-non-sicuro. Nessun test aggiunto.

## Non coperti o non verificati
- 208, 211 (realOr), 608 caso 3 positional (coperto solo come 64 da parseFlags).
- Nomi esatti dei flag, formati dei messaggi, `opts.env` verso confinedSpawnSync, exit code di status: da confermare in esecuzione.
- Mutator non rieseguito; comportamento in WSL non verificato.
