# Handoff 03_esito (criteri-test-001)

Dryer: 1 coppie toccate, 1 motivate, 155 non toccate, log 4ecd985db3c1

## Criteri di accettazione
1. L'esito dei criteri con `tests` lo calcola Caronte (`computeCriteria`); il resoconto del worker resta `workerClaim`. Test in `tests/criteria-outcome.test.cjs`, tabella completa e giri veri.
2. Un test sostituito da uno banale rende vecchia la prova rossa: il nuovo check riesegue la base, la trova verde e la review resta `blocked`.
3. Percorso isolato con la stessa prova; `reviewBinding` contiene `redDigest`.
4. Modelli TLA+ (T01) e Z3 (T02) in `formal/criteria`, con quattro mutanti.

## Log di azioni e motivi
- criteria-proof.cjs: aggiunti `computeCriteria`, `criteriaView`, `linkedCriteria`, `acceptanceOf`, `coversRequired`, `redDigestOf`. Motivo: tenere in delivery.cjs solo le chiamate.
- delivery.cjs: un piano senza criteri legati dà lo stesso risultato di prima.
- proveRed: opzione `sourceRoot`, perché nel percorso isolato i test attuali stanno nella copia candidata.
- Documenti, CI e decisione registrata in `docs/decisioni/`.
- delivery.cjs: `plan` e `handoff` divise in funzioni con nome (CRAP 31 e 19 prima, sotto 10 dopo), stessi controlli, stesso ordine e stessi messaggi. Tolto il ternario annidato in check (962b2621f9e76dfb). Quello in enforceStrictTool (9390667197b57261) resta: correggerlo farebbe entrare nella fase una funzione grande che non c'entra, si corregge con /correggi-lint.

## Duplicazioni motivate
- c1913019b6bd: `tests/formal-criteria.test.cjs` e `tests/formal-ts-quality.test.cjs`. Stesso controllo di struttura su due suite formali diverse; ogni suite deve poter cambiare senza l'altra.

## Mutanti equivalenti
- 1b45e7c1d923: `item.openConstraint ?? null` in `handoffEntry`, con `||` al posto di `??`. `validConstraint` ammette solo null, undefined o testo non vuoto, quindi i due operatori danno sempre lo stesso valore.
