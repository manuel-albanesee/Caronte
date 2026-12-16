# 32_collaudo_v10

Registrare nel dossier `docs/Caronte_Dossier_Accettazione_Isolamento.md` l'esito della prova dal vivo V10 (canale Claude reale), eseguita dal coordinatore il 2026-12-16 su Windows 11 build 22631 con `claude -p` (Claude Code 2.1.348), backend `fake` (simulato, non attestato), in un progetto Git temporaneo con i hook del kit, già rimosso.

Esito reale:
- `isolate enable --backend fake --allow-simulated`, poi `delivery plan` con `CARONTE_ISOLATION_WORK` fuori dal repo: copia candidata creata fuori dal repo.
- Con `claude -p --agent implementazione-sonnet` (senza delega) il worker ha scritto nella copia candidata ma il `check` ha risposto "Nessun test mirato autorizzato per questo piano": serve la delega via Agent con brief valido e fase ICM (nessun grant senza delega).
- Delega via Agent con copia già modificata prima della delega: rifiutata, "La copia candidata è stata modificata prima della delega: ricrea il piano".
- Delega valida (brief a sei campi, ICM_RUN/ICM_STAGE, ECC_TOOLS: [], FSR_SKIP, REVIEW_ID): il subagent ha modificato solo `src/app.txt` della copia candidata con Edit (permesso con `--add-dir <copia>`); la Edit sul file reale è stata NEGATA dall'hook PreToolUse:Edit ("Modalità isolata: si scrive solo nella copia candidata ..."); il file reale è rimasto `ciao`.
- `check` eseguito dal worker: ok true, `isolated: true`, `simulated: true`; un `cd <root> &&` davanti al comando è stato bloccato dall'hook Bash.
- `review`: diff present, checks pass, freshness current, isolated true; patch `+modificato`.
- `apply` del coordinatore con report APPROVATO e `--confirm`: status APPLIED, indice Git invariato, il file reale contiene `ciao` e `modificato` solo dopo apply.
Limiti: backend simulato (nessun confinamento reale), un solo file, un solo worker; il percorso Windows non attesta Sandlock.

Cosa fare: aggiornare la riga V10 della tabella e la riga "Canale Claude reale" dell'elenco dei limiti (V10 passa da SIMULATO a ESEGUITO (canale Claude) per il flusso con backend simulato, restando SIMULATO per il confinamento). Scrivere solo ciò che sopra è stato eseguito. Nessun altro file.
