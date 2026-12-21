# Handoff fase 11_apprendimento (ptc-v3-001)

## Azioni e motivi
- Creato `tools/ptc-local/learn.cjs`, modulo puro (solo `node:crypto`): firma strutturale, hash, conteggio, candidati, template, review, rollback.
- `ptc-local.cjs`: `rotateAttempts` rifattorizzata in `rotateFile`; `recordAttempt` chiama `recordSignature` (file laterale `signatures.jsonl`); `runResultAttempt` porta la firma in una proprieta non enumerabile `_sig`, cosi le 16 chiavi di attempts restano invariate; aggiunti `sessionOf`, `readJsonl`, `learnCandidates` (esportata). Nessuna nuova lettura `process.env`, nessun tool MCP o flag CLI.
- Sezione 13.8 nel contratto.
- Test T27 in `tests/ptc-learn.test.cjs`.

## Mappa test-criterio
- C0: costanti ed export. C1: firma, hash, non contaminazione. C2-C3: countable/isRetry, confini 19/20/21 e 2/3/4, sessioni null, ordine, loop di errore, retry.
- C4-C5: end-to-end, join per attempt, sessione mcp/cli, telemetria off, riga malformata.
- C6-C7 (T27): op_not_allowed, review fallita con riferimenti invariati, sha256 di recipes.cjs e recipe-index.cjs, rollback.
- C8: end-to-end 20 esecuzioni in 3 sessioni, guardie di sorgente. C9: sezione 13.8. C10: questo handoff.

## Esito check
`node .claude/routing/delivery.cjs check 7e7df3c6-85b5-4d96-a870-e0c9fe3806ed`: ok, 15 file di test exit 0. Ricevuta: `C:\git\Caronte\.git\claude-routing-work\7e7df3c6-85b5-4d96-a870-e0c9fe3806ed\test.json`.

## Mutanti sopravvissuti
Primo giro dell'orchestratore su learn.cjs: 66/96 = 68,8%, 30 sopravvissuti. Aggiunti test mirati con deepStrictEqual esatti (prefisso "M" in tests/ptc-learn.test.cjs): tipi argomenti, op e argomenti di passo, dipendenze (avanti/self/distanze/ordine/dedup), mappa id e piano degenerato, conteggio e chiave retry, first/last e ordinamento, soglie esplicite e predefinite, buildTemplate no_signature, review (throw, truthy non-true, knownCases non array, revision). Check rieseguito: ok. Secondo giro: 90/96 = 93,8%. Aggiunto il test "M chiave retry e ordine per runs" per r.87 (`+`->`-`) e per il comparatore r.106 (`1`/`0`, `<`/`>`). Terzo giro: 90/96, aggiunto "M retry con record intercalati" per r.87. r.106 `1`->`0`, `0`->`1`, `<`->`<=`, `>`->`>=` equivalenti: hash unici e il sort di V8 sposta solo con valore negativo, quindi 1 e 0 danno lo stesso ordine. Equivalenti motivati: r.132 `ok=false`->`true` (valore iniziale sempre sovrascritto); r.106 `<=`/`>=` (equivalenti perche le chiavi hash sono uniche, il confronto a pari hash non avviene). Punteggio finale da rimisurare a cura dell'orchestratore (non eseguito da me). CC finale max 9 (crapper dell'orchestratore).

## Limiti noti
- Rotazione di signatures.jsonl e errori di scrittura non coperti da test dedicati (la scrittura e dentro il try/catch esistente).
- Gli attempt di percorso errore non producono firma.
- CC <= 9 confermato dal crapper dell'orchestratore (max 9).

## Riserva
CONTEXT.md:10 parla di "punto di lettura" della telemetria, mentre C4 aggiunge una scrittura nello stesso punto (`recordAttempt`).

## File di controllo
Nessuno.
