# Fase 02_budget: un'invocazione del runner costa 1 lettura (TDD, ub-mode)

Comandi dalla root. Input vincolanti:
- `.icm/ptc-locale/05_budget/output/ptc-locale-001/handoff.md`: come la v1 aggancia `calls.jsonl` al budget (`ptcSeenAt`, `ptcRecord`, `pendingPtcCalls`);
- `.claude/routing/policy.json` (soglie `maxReads`);
- `tests/policy.test.cjs`: regressione, da NON modificare.

## Problema
Nella v1 `pendingPtcCalls` in `.claude/routing/policy.cjs` somma il campo `calls` di ogni record di `calls.jsonl` successivo a `ptcSeenAt`. Il compito "stato di 2 run" costava quindi 24 letture contro le 2 della lettura diretta, pur risparmiando il 75% dei byte. Il runner è una sola chiamata Bash che raggruppa più tool: deve costare come una lettura.

## Comportamento richiesto
1. Ogni record valido di `calls.jsonl` con `at > ptcSeenAt` vale 1 lettura, qualunque sia `calls` (anche 0, ad esempio un piano fallito con E_DEADLINE dopo l'avvio). Il runner scrive un record per esecuzione, fallite comprese; `--validate` ed errori di parsing o validazione non scrivono record e non costano.
2. Restano invariati: il formato di `calls.jsonl`, `ptcSeenAt` e i suoi reset (Agent/Task, nuovo turno), il solo thread principale, il diniego Bash del runner quando `reads >= maxReads`, i record malformati ignorati.
3. Il nome della funzione può restare `pendingPtcCalls` o diventare `pendingPtcRuns`; se cambia, aggiornare tutti i chiamanti in `policy.cjs`.
4. Il runner (`tools/ptc-local/ptc-local.cjs`) NON si modifica in questa fase.

## Divisione del lavoro
- Worker (ecc-tdd-guide, Sonnet 5.5 medium): aggiorna `tests/ptc-local-budget.test.cjs` con test rossi per i punti 1-2 e lo consegna. Non scrive `.claude/routing/policy.cjs`, che è un file di controllo.
- Orchestratore: implementa la modifica minima in `.claude/routing/policy.cjs` finché i test sono verdi.

## Test minimi (`tests/ptc-local-budget.test.cjs`)
1. Un record `{calls:30}` dopo `ptcSeenAt` aggiunge 1 lettura, non 30.
2. Tre record (`calls` 0, 1, 24) aggiungono 3 letture.
3. Record con `at <= ptcSeenAt` o malformati non contano.
4. Con `reads >= maxReads` il comando Bash che invoca `ptc-local.cjs` viene negato come nella v1.
5. I test esistenti della v1 che assumevano costo = `calls` vanno adattati alla nuova regola nel solo `tests/ptc-local-budget.test.cjs`, con il motivo nel handoff.

## Vincoli di qualità
- ub-mode: TDD prima; le funzioni toccate in `policy.cjs` restano con CRAP<10.
- Il worker esegue solo `node --test tests/ptc-local-budget.test.cjs`. L'orchestratore esegue il verify della fase e, dopo la revisione del diff, crapper e mutator limitati a `.claude/routing/policy.cjs` con test command `node --test tests/ptc-local-budget.test.cjs tests/policy.test.cjs` (routing escluso: troppo lento per ogni mutante). Il mutator si lancia sempre con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`: le copie di lavoro collegano `tests/` con un symlink e senza queste opzioni i `require` risolvono i sorgenti originali (punteggio falso 0%). I mutanti sopravvissuti nelle righe toccate si chiudono prima della fase.

## Handoff
`.icm/ptc-locale-v2/02_budget/output/ptc-locale-v2-001/handoff.md`: test aggiunti o adattati con motivo, diff atteso in `policy.cjs`, esito dei test, log azioni e motivi.

## Criterio di arresto
`node --test tests/ptc-local-budget.test.cjs tests/policy.test.cjs tests/routing.test.cjs` verde con `policy.cjs` implementato dall'orchestratore e handoff scritto.
