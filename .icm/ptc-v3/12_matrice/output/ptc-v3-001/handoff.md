# Handoff fase 12_matrice (run ptc-v3-001)

## Azioni e motivi
- Creato `tests/ptc-differential.test.cjs`: seed base 20260512, 100 corpus (mulberry32), oracolo JS puro confrontato con ricetta grep_rank e piano v1, piu 2 test di sensibilita dell'oracolo. Check: exit 0.
- Creato `tests/ptc-matrix.test.cjs`: tabella MATRIX congelata (T01..T30), un test indipendente per ciascun ID (titolo "Tnn: ...") e test finale "matrice completa" (deepStrictEqual su MATRIX e sui titoli del sorgente: esattamente T01..T30, nessun duplicato o mancanza). Check: exit 0, 31 test, 30 pass, 0 fail, 1 skipped.
- Nessun modulo di produzione e nessun test di fase toccato.

## MATRIX (ID -> test di fase esistente che copre il tema)
T01 ptc-local.test.cjs (CLI); T02 ptc-local-grammar.test.cjs; T03 ptc-run-policy.test.cjs; T04-T07 ptc-recipe-grep-rank.test.cjs; T08, T09 ptc-recipe-grep-rank.test.cjs; T10, T11 ptc-coverage.test.cjs; T12-T14 ptc-local.test.cjs (limiti); T15 ptc-local.test.cjs (scadenza); T16 ptc-local.test.cjs (E_PATH_DENIED); T17 nessuno; T18 ptc-local.test.cjs (--expect); T19 ptc-mcp-install.test.cjs; T20 ptc-mcp-policy.test.cjs; T21 ptc-run-policy.test.cjs; T22 ptc-telemetry.test.cjs; T23 ptc-recipe-index.test.cjs; T24, T26, T28, T30 ptc-cache.test.cjs; T25 ptc-handles.test.cjs; T27 ptc-learn.test.cjs; T29 ptc-coverage.test.cjs.

## Stato reale: 30/30 presenti
Titoli presenti: T01..T30 piu "matrice completa".

## Limiti dichiarati
- T08 e T11: verificato solo il lato ricetta; il lato piano v1 (exit 7 oltre 1000 / text_truncated) non e aggiunto.
- T18: la parte cache usa due radici diverse.
- T19: verificati idempotenza, server estranei preservati, due sole voci mcp__ptc__, opt-out. Per fase 14/15: aggiornamento di voce ptc obsoleta, rimozione su progetto gia installato.
- T20: verificati soglie 24 passa / 25 negato e validate mai negato. Per fase 14/15: calls.jsonl ed enforce-worker.
- T26: 8 richieste seriali con la stessa cache (niente Promise.all, per vincolo di memoria); non copre la concorrenza reale.

## Esito del check
`node .claude/routing/delivery.cjs check a40bdf65-7dc3-465f-aec2-b54982081670`: ok, 2 file, exit 0 entrambi. Ricevuta: `.git/claude-routing-work/a40bdf65-7dc3-465f-aec2-b54982081670/test.json`.

## Skip
Un solo skip: T16 symlink, solo per privilegi mancanti (EPERM/EACCES), con motivo nel messaggio.

## Difetti trovati
Nessuno.

## Mutator
Non applicabile (solo test, nessun codice di produzione). Criterio alternativo: C1 completezza T01..T30 (soddisfatto, 30/30) e C4 sensibilita dell'oracolo (soddisfatto nel differenziale).

## File di controllo
Nessuno.
