# Handoff 02_sidebar (barra-icm-001)

## C1 - register.js e view.js
- register.js: `chainManifest` valida il marcatore `[ICM:<manifest>]` (relativo, senza `..`, senza percorso assoluto o backslash, termina con `/run.json`); `refreshChains` legge run.json e `<dir>/.state-<runId>/<fase>.json`, conta `pass` con `at >= startTime`, `fail` fresco imposta `failed`, `current` = prima fase non superata. Il record `{ chain: { done, total, current, failed } }` e' unito al record del piano (o `{ closed: true, chain }`); si aggiorna finche' l'agente e' attivo, non si rilegge se concluso con record. Errori di lettura: nessun record. `refreshPlans` ignora record senza `id`; la creazione del piano di consegna preserva `chain`.
- view.js: `checkpoints` usa `plan.chain` (percent = floor(done*100/total)); la barra aggiunge ` · <fase corrente>` o ` · fallita: <fase>`; per le catene non si mostra `testDetail`. Piani di consegna invariati.
- Esito: implementato; verifica tramite check (vedi report).

## C2 - tests/panel.test.cjs
- Aggiunti 3 test: percentuale 0/50/100, ricevute precedenti ignorate e fase fallita, manifest non validi (`..`, assoluto, drive, senza `/run.json`) e agente senza marcatore.
- Esito: scritti; esecuzione tramite check (vedi report).
