# Handoff 01_formato (criteri-test-001)

Dryer: 3 coppie toccate, 3 motivate, 153 non toccate, log a872c254065d

## File
- Nuovo: .claude/routing/criteria-proof.cjs (validateCriteria, linkedTests; funzioni piccole, dipendenze iniettate).
- Nuovo: tests/criteria-proof.test.cjs (16 errori con testo esatto, 5 piani validi, linkedTests, 3 prove via delivery.plan su repository Git temporaneo).
- Modificato: .claude/routing/delivery.cjs, 2 righe (require e chiamata dopo il controllo generico di criteria).

## Esito
`node --test tests/criteria-proof.test.cjs tests/routing.test.cjs tests/delivery-guards.test.cjs`: 0 fallimenti.

## Log di azioni e motivi
- Un criterio con `untestable` valido esce dopo il controllo 2: nessun controllo su tests/expect.
- Un `untestable` non stringa vale come motivo vuoto (messaggio 2).
- Il controllo 8 salta criteri con expect o tests non validi (già rifiutati prima nel flusso).
- Wrapper in delivery: `test => ({id: testId(test), runner: test.runner})`, per non cambiare `testId`.
- Test scritti insieme al modulo (non red-first reale): il modulo era nel brief a firma fissa.
- Mutator eseguito dall'orchestratore sulle funzioni toccate e sul modulo nuovo intero.

## Problemi vecchi dell'analisi statica
- 9390667197b57261: ternario annidato in `enforceStrictTool`, non toccato dalla fase; si corregge con /correggi-lint.

## Mutanti equivalenti
- 1b45e7c1d923: `item.openConstraint ?? null` in `handoffEntry`, con `||` al posto di `??`. `validConstraint` ammette solo null, undefined o testo non vuoto, quindi i due operatori danno sempre lo stesso valore.

## Duplicazioni motivate
- a04a9a770ee2, 133c1b1da183, 3bb03f275658: la cartella temporanea `pxDir` di `tests/criteria-proof.test.cjs` somiglia a quelle di `tests/helpers/formal-lab.cjs`, `tests/lint-tools.test.cjs` e `tests/reuse-search.test.cjs`. È un aiuto di prova di tre righe; resta qui per non legare questi test al laboratorio formale. Da unificare insieme alle altre copie nel giro finale.
