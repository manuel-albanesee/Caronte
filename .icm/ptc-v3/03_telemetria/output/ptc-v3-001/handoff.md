# Handoff 03_telemetria

## Azioni
- `tools/ptc-local/ptc-local.cjs`: `recordAttempt`, `rotateAttempts`, `attemptOf`, `runResultAttempt`, `telemetryOff`; `runPlan` registra l'evento nel ramo di validazione fallita e dopo `buildResult` (incluso E_DEADLINE). Validate-only senza scritture. `executePlan` restituisce anche `cov` (copertura dell'output). L'interruttore legge direttamente `process.env.CARONTE_PTC_TELEMETRY` (nessun alias).
- `tools/ptc-local/ptc-mcp-server.cjs`: passa `source: 'mcp'`; la CLI passa `source: 'cli'`.
- `tests/ptc-telemetry.test.cjs` (nuovo, include T22): successo, errore tool, E_DEADLINE, piano non valido, validate-only, rotazione, interruttore, assenza di dati sensibili.
- `tests/ptc-run-policy.test.cjs`: asserzione voluta e motivata in commento: con piano non valido niente runs/calls, un solo evento in attempts.jsonl (E_SCHEMA/E_REF); le altre asserzioni invariate.
- `docs/Caronte_PTC_Locale_Contratto.md`: sezione "Telemetria per tentativo" nel capitolo 8.

## Formato evento
`{v:1, at, attempt, source, mode:'run', recipeId:'plan', revision:3, planHash, calls, inputBytes, outputBytes, complete, causes, status, durationMs}`. File `attempts.jsonl` nella logDir; interruttore `CARONTE_PTC_TELEMETRY=off|0|false`; rotazione a 1 MiB in `attempts.1.jsonl`.

## Esito
`node .claude/routing/delivery.cjs check effaba91-3cc5-4c57-b93d-633e2650b99f`: ok su 5 file (ricevuta in .git/claude-routing-work/effaba91-.../test.json).

## Deroga esplicita al guard sull'ambiente
- `tests/ptc-local.test.cjs`: il test "sorgente" rimuove la sola chiave `process.env.CARONTE_PTC_TELEMETRY` e vieta ogni altro `process.env`, `process['env']` e `= process` (funzione `envViolations`). Motivo: l'interruttore della telemetria e' l'unica lettura d'ambiente necessaria al runner. Il test `sorgente: la deroga env ammette solo CARONTE_PTC_TELEMETRY` verifica la regola su stringhe d'esempio (altra chiave, prefisso della chiave, accesso con parentesi, destrutturazione, alias).

## Mutator: sopravvissuti uccisi ed equivalenti
- r.738 `size > ATTEMPTS_MAX_BYTES` -> `>=`: ucciso dal test di confine (1 MiB esatto non ruota, 1 MiB + 1 byte ruota).
- r.747 `v: 1` -> 0: ucciso, il test asserisce `v === 1`.
- r.752 attemptOf (calls, outputBytes, planHash, complete, causes, inputBytes UTF-8, durationMs con `-` al posto di `+`): uccisi dal test "campi di attemptOf" (piano non valido con carattere multibyte, 0 <= durationMs < 5000).
- Equivalente: r.736 `let size = 0` -> 1. Se `statSync` lancia, il catch fa return prima di usare `size`: il valore iniziale non e' mai osservato.
- r.771 e' codice preesistente di writeLogs, non toccato.

## Nota 2026-12-21 (correzione regressione fase 08)
- Regressione introdotta dalla fase 08: `recordAttempt` aggiunge il campo `route` al record.
- `tests/ptc-telemetry.test.cjs` (test "successo"): asserzione sulle chiavi aggiornata a 16 chiavi (aggiunta `route`), deepEqual completo, non indebolita; aggiunti `ev.calls === 1` e `deepStrictEqual(ev.route, {suggested:'L0', actual:'L1', reason:'single_tool', marginBp:2500, costL0:null, costL1:null, monetary:false, agree:false})`. Valore effettivo coincidente con l'atteso, nessuna discrepanza.
- Mutator non richiesto: cambiano solo asserzioni di test. File di controllo: nessuno. Codice di produzione e altri test invariati.
- Esito: `delivery.cjs check ebe706e7-b340-4868-acb7-f8477d9a1826` ok su 6 file.

## Aperti
- Crapper e mutator non eseguiti (spettano al coordinatore). Complessita attesa bassa (funzioni nuove con 1-3 rami); `runPlan` ha un ramo in piu.
- `token-usage.cjs` e il suo test non toccati (non fuori perimetro dei percorsi assegnati).
