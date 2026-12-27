# Handoff fase 02_prova_rossa

Dryer: 0 coppie toccate, 0 motivate, 156 non toccate, log e89223f4e310

## Log di azioni e motivi
- execute classifica sul testo di run.log (fino a 1 MB), con ripiego su run.tail: la coda di 1200 caratteri perdeva le righe `# Error: Cannot find module`.
- load-env e timeout non restano in cache (cacheOf) e un receipt che li contiene non viene riusato in proveOnce; redFreshness invariata.
- Oltre il budget la classe e `timeout` (contratto), non `budget`; test esistenti aggiornati.
- Commento di classifyBase corretto: rossi validi sono assertion e load-attributed.
- Titoli TAP: tolti gli escape `\#` e `\\`; il confronto col nome file normalizza `\` in `/` (Windows).
- File del piano alla baseline scritti con un secondo indice (read-tree/checkout-index) invece di git show, per non rovinare i file binari.
- Test aggiunti in tests/criteria-red.test.cjs: log intero, no-cache transitori (2), titoli TAP.
- Verifica: node --test tests/criteria-red.test.cjs tests/criteria-proof.test.cjs: 74 pass, 0 fail.

## Problemi vecchi dell'analisi statica
- 9390667197b57261: ternario annidato in `enforceStrictTool`, non toccato dalla fase; si corregge con /correggi-lint.

## Mutanti equivalenti
- 1b45e7c1d923: `item.openConstraint ?? null` in `handoffEntry`, con `||` al posto di `??`. `validConstraint` ammette solo null, undefined o testo non vuoto, quindi i due operatori danno sempre lo stesso valore.
