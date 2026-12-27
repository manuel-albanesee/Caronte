# Handoff 03_piano-accettazione (requisiti-versione-001)

Dryer: 0 coppie toccate, 0 motivate, 172 non toccate, log 93d0df2f0ed9

## Consegna

- `.claude/routing/requirements.cjs`: `planRequirement`, `acceptanceLines`, `accept` (comando `accept <REVIEW_ID>`), `main` con `today` iniettabile.
- `.claude/routing/delivery.cjs`: `requirementRef` nel piano e `loadReview`.
- `.claude/routing/autopilot.cjs`: RIUSO nel passo 2, nessuna logica duplicata.
- `tests/requirements-plan.test.cjs`: aggiunto il test «percorso vero» e corretto quello della data. Nessuno skip, nessun test tolto.

## Criteri di accettazione

- Percorso vero in repository temporaneo: requisito, piano red-green con `requirement`, `authorize`, codice e test scritti, `delivery.check` verde, `delivery.review` con `proven-pending-coordinator-review`, `accept` con riga attesa, riga incollata, `status` con codice 0 e `AC-01 accettato (r1)`. Check e review sono quelli veri, non un `review.json` scritto dal test.
- Data locale: `RQ.main` chiamato senza `today`; la data della riga è confrontata con la data locale calcolata subito prima e subito dopo (mezzanotte).
- Test mirati `tests/requirements-plan.test.cjs`: 23 test, 23 passati, 0 falliti.
- Restano all'orchestratore: suite completa, crapper, mutator, quality.json, ricevuta.

## Log di azioni e motivi

- Scelta: preparazione imitata da `tests/criteria-outcome.test.cjs` (`authorize` e `state.bind`); motivo: la prova rossa richiede un piano autorizzato.
- Scelta: la data è provata con una chiamata diretta a `RQ.main` senza `today`; motivo: `run()` ricadeva sul valore '2026-12-28'.
- Motivo Dryer: solo test toccati e nessuna duplicazione rilevata; il valore reale lo scrive l'orchestratore.

## Problemi vecchi dell'analisi statica
Non introdotti dalla fase e fuori dalle funzioni toccate; si correggono con /correggi-lint.
- autopilot.cjs: e47141297d593dc1 (espressione regolare lenta), 0e4419de28e986d2 (modelli di testo annidati).
- delivery.cjs: 9390667197b57261 (ternario annidato in `enforceStrictTool`).

## Mutanti equivalenti motivati
- 7f435666ec83, 76cbcc82356e (splitFrontMatter, `end + 1`): già motivati nella fase 02. Prima di una sezione `## ` nessuna riga viene letta, quindi il risultato è identico.
