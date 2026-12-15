# Handoff fase 29_candidato_enforce

REVIEW_ID: 1579adca-bca0-4b64-9f40-a55eed0036ad

## Esito per criterio

- C1 (re-export): fatto. `isolated-delivery.cjs` riesporta `exportCommit` e `digestTree` da `isolation.cjs` (due righe nel `module.exports` finale). Il digest del modulo cambia: i test lo calcolano a runtime con `moduleDigest(kit)`.
- C2 (casi V10, V02, perimetro): scritti in `tests/isolation-candidate.test.cjs` (15 test). V10 a-d (senza isolamento, isolamento attivo, modulo manomesso, isolamento disattivato a meta consegna), V02 reviewer e implementer, perimetro (percorso con `..`, symlink, `.env`, lettura di `.git`), errori di piano isolato (senza test, senza criteri, file protetto o segreto, modifiche non committate), `remove`, assenza di cartelle residue.
- C3 (nessuna regressione): nessun file di controllo o test preesistente modificato. Non ho potuto eseguire `node --test` (shell limitata a `check`). Il coordinatore ha verificato: 15 test, 14 pass, 1 skipped.

## Test saltato

Il test "perimetro: symlink nella copia negato" chiama `t.skip` se `fs.symlinkSync` fallisce (su Windows senza privilegio o modalita sviluppatore). Il salto e previsto dal design, non e un errore.

## Presupposti del DESIGN che non hanno retto

Nessuno osservato. Non ho eseguito i test io stesso; l'esito 14 pass e 1 skipped e quello riferito dal coordinatore.
