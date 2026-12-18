# Fase 01_piano: piano di integrazione del programmatic tool calling in Caronte

Comandi dalla root. Scrivi `docs/Caronte_Piano_Integrazione_PTC.md` (italiano, stile degli altri doc in docs/) e `.icm/ptc-plan/01_piano/output/ptc-plan-001/handoff.md` (3 righe). Riferimenti: docs/Caronte_Programmatic_Tool_Calling.md (sintesi API, opzioni A/B/C, PoC), tools/ptc-poc/ptc-runner.cjs (PoC esistente, trasporto simulato), .claude/hooks/*.cjs, .claude/routing/policy.json, docs/Caronte_Analisi_Funzionale_Isolamento_Subagenti.md.

## Stato di partenza (fatti verificati)
- Il PoC `tools/ptc-poc/ptc-runner.cjs` esiste ed e' testato con API simulata (8 test); nessuna prova reale (nessuna chiave API, host api.anthropic.com non raggiungibile dalla sessione). Non e' collegato a hook, routing, FSR o skill.
- Caronte e' un kit di hook e routing sopra Claude Code e non ha chiamate dirette alla Messages API. Gli hook (enforce-worker, validate-agent-brief, coordinator-budget) non vedono ne' le chiamate del runner ne' quelle interne al codice di code execution.
- La funzione richiede l'API a pagamento (chiave), container ospitato da Anthropic, ZDR non eligibile, dati fino a 30 giorni; Haiku 4.5 non la supporta. Parti della pagina Anthropic (retention, ZDR, prezzi, benchmark) non sono lette verbatim: da verificare.
- Skill esistenti in .claude/skills: indaga, decisione, implementa, sviluppo-icm, icm-architect, ub-mode, caronte-panel, telemetria.

## Contenuto del piano (fasi, ciascuna una fase ICM con TDD ub-mode e criterio di arresto)
- Fase 0, verifica e prerequisiti (decisioni dell'utente): rilettura integrale della pagina e conferma dei punti da verificare; chiave API fornita con il modulo sicuro (mai in chat o nel repo); abilitazione dell'host api.anthropic.com nell'ambiente; decisione scritta dell'utente sulla compatibilita' con la policy di isolamento (container Anthropic, ZDR assente, retention 30 giorni).
- Fase 1, misura con criterio di arresto: `--live` su un compito reale (es. riassumere i documenti di docs/), con e senza `allowed_callers`; raccogli token fatturati, round trip, latenza, qualita'; soglia di risparmio fissata PRIMA (proposta: >= 20%); sotto soglia si ferma e resta PoC.
- Fase 2, integrazione minima opt-in: skill `/indaga-ptc` che fa lanciare il runner al coordinatore via Bash (quindi sotto GateGuard e RTK); runner dentro una fase ICM con classe di routing dedicata (solo modelli supportati, Haiku 4.5 escluso); disattivato di default, attivato da variabile esplicita; il runner scrive la propria telemetria in record-telemetry perche' gli hook non vedono le chiamate interne.
- Fase 3, sicurezza: executor in sola lettura con whitelist di percorsi, limite di dimensione dell'output, nessuna scrittura; chiave solo da variabile d'ambiente, mai stampata o scritta; runner bloccato quando l'isolamento e' attivo salvo consenso esplicito.
- Fase 4, distribuzione: voci in previous-files.json con hash rigenerati, install.cjs, GUIDA.md, test di installazione e test del kit.
- Le fasi 2-4 partono solo se la misura della fase 1 e' favorevole. Inserisci per ogni fase: obiettivo, file toccati, test/criteri di accettazione, rischi, cosa serve dall'utente.
- Chiudi con: rischi aperti (punti non verbatim, costo API separato, perdita di visibilita' degli hook, retention dei dati), alternativa a costo zero (opzione A: non fare nulla e monitorare Claude Code) e domanda di decisione per l'utente.

## Criterio di arresto
Documento e handoff scritti. Non toccare altro e non creare codice.
