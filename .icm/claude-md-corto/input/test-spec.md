# tests/claude-md-corto.test.cjs (node:test, solo fs, percorsi da __dirname)

1. Tetto: byte di CLAUDE.md (con \r\n normalizzato in \n) <= 11500 (misura del testo deciso, 10978, arrotondata al 500 superiore). Prima riga `# Routing dei modelli e ICM`.
2. CLAUDE.md cita questi percorsi e ciascuno esiste: `.claude/routing/CONSEGNA.md`, `.claude/routing/ICM.md`, `.claude/skills/sviluppo-icm/SKILL.md`, `.claude/skills/ub-mode/SKILL.md`, `.claude/skills/ptc-locale/SKILL.md`.
3. Regole spostate presenti nelle destinazioni:
- CONSEGNA.md: /general-purpose e claude sono negati/, /ESCALATION: <tentativo precedente e nuova evidenza>/, /ricevuta check ICM fallita della fase vale come evidenza/, /FSR_SKIP: <motivo concreto>/, /Il subagent li usa prima di cercarne altri/, /`ICM_STAGE: id` su righe separate/, /i file di test contano nel totale dei file/, /OBIETTIVO ampio/, /lightPath\.enabled=false/, /sorgente del kit/, /LAVORO_LEGGERO: <motivo di almeno 20 caratteri>/, /tests fuori piano/, /light-path\.cjs settle/, /anche senza review/, /motivo `deleted`/, /crapper e mutator non si possono eseguire/, /rifiuta le coppie toccate senza motivo/
- sviluppo-icm/SKILL.md: /non cancellano la cronologia/, /ICM_SKIP non è ammesso/, /docs\/Caronte_Autopilota\.md/
- ub-mode/SKILL.md: /--receipt <dir-fase>/, /`--full` disattiva riuso/, /dereference: true/, /Keep a Log/, /UB_TOOLS_DIR/
- ptc-locale/SKILL.md: /E_SCOPE/, /icm_summary/, /file_stats/, /multi_grep/, /agent sconosciuti/, /ptc_validate/, /Caronte_PTC_Benchmark/
- ICM.md: /\[ICM:<percorso run\.json>\/<id fase>\]/, /TaskCompleted/
4. Regole non imposte dal codice, ancora in CLAUDE.md: /non usarlo mai per accettare il lavoro/, /solo da un prompt dell'utente/, /mai su main/, /Dryer: <T> coppie toccate/, /solo l'orchestratore può eseguire tutta la suite/, /il verify di ogni fase/, /«non eseguita»/, /\[ICM:<run\.json>\/<fase>\]/, /prima della prima delega della sessione/.
