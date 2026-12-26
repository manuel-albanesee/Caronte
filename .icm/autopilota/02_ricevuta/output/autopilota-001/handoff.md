# Handoff 02_ricevuta (autopilota-001)

## Esito
- `.claude/routing/quality-receipt.cjs` (nuovo): `review` e `check`. `tools/ub-quality/ub-quality.cjs`: `--run --receipt <dir-fase>`.
- 70 test mirati verdi. Crapper: nessuna funzione toccata oltre 10. Mutator: 210 mutanti, 205 uccisi, 5 sopravvissuti.

## Azioni e motivi
- Bozza e test scritti da implementazione-sonnet (Sonnet 5.5 medium), diff letto dall'orchestratore. `.claude/routing/` è riservata all'orchestratore: il worker ha scritto una bozza in questa cartella, l'orchestratore l'ha copiata al percorso finale e poi rimossa.
- Dopo la prima revisione: regola unica «voce più interna» per CRAP, sopravvissuti e non coperti; `NODE_TEST_CONTEXT` tolto dai processi figli; crap.edn vecchio eliminato prima dei tool; maxBuffer ampio.
- Difetto preesistente corretto: su Linux `ub-quality --run` lanciava la directory del tool (EACCES) invece di `<tool>/<tool>`.
- La copertura è generata con il runner di Node (`coverage/lcov.info`, rimosso a fine esecuzione): senza, il mutator considera tutto non coperto ed esce 0.

## Mutanti sopravvissuti
- `40aaa0b9f3ba` parseForms, `?? -> ||`: equivalente, motivato in `review.json`.
- shellCandidates (3) e isEperm (1): funzioni non toccate dalla fase, non bloccano.

## Limiti
- In questo ambiente `delivery.cjs check` non riceve l'autorizzazione dall'hook Agent: i test mirati li ha eseguiti l'orchestratore.
- Una funzione annidata è vista solo se crapper la elenca (funzioni top-level e metodi).

## Ripresa
Prossima fase: 03_stopcheck.
