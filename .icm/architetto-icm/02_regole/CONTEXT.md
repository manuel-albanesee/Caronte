# Fase 02_regole: architetto-icm come comportamento di default

Comandi dalla root. Documentazione e regole, senza logica: i tool di qualita' ub-mode non servono (motivo: nessun codice). Prerequisito: fase 01_profilo valida (profilo `.claude/agents/architetto-icm.md` esistente e applicato dagli hook).

## Cosa scrivere
1. `CLAUDE.md`, sezione "Routing dei modelli e ICM": una regola breve, nello stile esistente: la catena ICM (manifest `run.json` e contratti `CONTEXT.md`) la scrive per default il profilo `architetto-icm` (Opus) su delega del coordinatore, con brief a sei sezioni, `ICM_RUN` del run da creare e `CAPABILITY: icm`; il coordinatore rilegge manifest e contratti (in particolare il `verify` di ogni fase: comando e argomenti devono essere quelli attesi, perché `icm.cjs check` li esegue) prima di eseguire `status` e `gate` e li registra in Git; `catena-icm` (Haiku) resta solo per eseguire i check in ordine durante il run e alimentare la barra di avanzamento della sidebar. Il coordinatore conserva la possibilita' di correggere i file `.icm` (file di controllo) e li scrive direttamente solo se il profilo non e' disponibile o l'isolamento strict lo impedisce. Aggiorna la frase esistente "se il run non esiste crealo con sviluppo-icm" in modo coerente. Attenzione: `install.cjs` copia questo blocco nel CLAUDE.md dei progetti installati: niente riferimenti specifici al repository Caronte.
2. `.claude/skills/sviluppo-icm/SKILL.md`: al passo della creazione del manifest, delega la scrittura di manifest e contratti ad `architetto-icm`; il coordinatore esegue gate e check; nota su `catena-icm` per l'esecuzione della catena.
3. `GUIDA.md`: aggiungi `architetto-icm` dove sono elencati i profili (accanto a `catena-icm`/`decisione-opus`), con modello Opus e ruolo; precisa il ruolo di `catena-icm` (check e barra della sidebar).

## Vincoli
File modificabili: solo gli output della fase. Modifiche minime, stile e lingua dei file esistenti.

## Handoff
`.icm/architetto-icm/02_regole/output/architetto-icm-001/handoff.md` con log azioni e motivi.

## Criterio di arresto
Verifica della fase superata e handoff scritto.
