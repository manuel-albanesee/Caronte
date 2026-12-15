# Handoff fase 23 - copia senza segreti

- isolation.cjs: `isSecretPath(relPosix)` pura ed esportata (stessa regex di SECRET_PATH in .claude/routing/delivery.cjs, non modificato). `exportCommit` salta i segreti e restituisce `skippedSecrets` (punto in cui il progetto reale viene copiato nella base).
- isolated-delivery.cjs: `freezeCandidate` rifiuta un candidato che contiene un segreto ("candidato contiene segreti (rifiutato)"); `deriveVerifyCopy` rifiuta un segreto nella copia (il digest resta uguale al candidato).
- Test F23 in tests/isolated-delivery.test.cjs: denylist, coerenza con delivery.cjs, export, freeze, copia derivata. Nessun default cambiato (opt-in).
- isolate-cli.cjs non contiene copie dirette: nessuna modifica.
