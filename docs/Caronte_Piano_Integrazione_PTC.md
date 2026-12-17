# Piano di integrazione del programmatic tool calling in Caronte

Stato: piano, nessuna modifica al codice. Base: `docs/Caronte_Programmatic_Tool_Calling.md` (sintesi della pagina Anthropic letta il 2026-12-17, con punti marcati "da verificare") e il PoC `tools/ptc-poc/ptc-runner.cjs`, testato solo con API simulata e non collegato a hook, routing, FSR o skill.

## Principio di partenza

Oggi Caronte non ha chiamate dirette alla Messages API: le deleghe passano da Claude Code (Agent/Task) e dagli hook. Il parametro `allowed_callers` appartiene alla richiesta API, quindi serve un client che lo invii. Senza Claude Code che lo esponga o un runner dedicato, non c'è nulla da configurare. Il piano procede quindi a fasi, con criteri di arresto, e non assume benefici non misurati.

Ogni fase è una fase ICM con sviluppo test-first secondo ub-mode e criterio di arresto esplicito. Le fasi 2-4 partono solo se la misura della fase 1 è favorevole.

## Fase 0: verifica e prerequisiti

**Obiettivo.** Chiudere i prerequisiti decisionali prima di qualunque codice.

**Attività.**
- Rileggere per intero la pagina Anthropic e confermare o correggere i punti marcati "da verificare" (prezzi, retention, ZDR, limiti, benchmark). Registrare data e esito.
- Verificare se Claude Code espone `allowed_callers`.
- Predisporre la chiave API tramite un modulo sicuro, mai in chat e mai nel repository.
- Abilitare l'host di rete necessario nell'ambiente di prova.
- Ottenere dall'utente la decisione scritta sulla compatibilità con la policy di isolamento: container ospitato da Anthropic, ZDR non eligibile, dati conservati fino a 30 giorni.

**File toccati.** Nessuno nel repository. Eventuale nota di verifica in `docs/`, solo su richiesta.

**Criterio di accettazione.** Elenco dei punti confermati o corretti con data, più decisione scritta dell'utente su isolamento e retention.

**Rischi.** Punti non verbatim possono cambiare il quadro; la retention può essere incompatibile con la policy.

**Cosa serve dall'utente.** Chiave API, autorizzazione alla rete verso il servizio, decisione sulla policy di isolamento.

## Fase 1: misura con criterio di arresto

**Obiettivo.** Stabilire se il risparmio è reale, prima di investire nell'integrazione.

**Attività.** Eseguire il PoC in modalità reale su un compito concreto, ad esempio riassumere i documenti di `docs/`, con e senza `allowed_callers`, a parità di task e modello. Raccogliere billed input e output token, numero di round trip, latenza, tasso di `invalid_tool_input` e timeout, qualità del risultato rispetto a un riferimento.

**Soglia fissata prima della misura.** Proposta: risparmio di almeno il 20% sui billed input token. Sotto soglia la misura si ferma e il PoC resta tale.

**File toccati.** Nessuno nel repository; i risultati vanno nell'handoff della fase.

**Criterio di accettazione.** Tabella con i dati raccolti su campione concordato, confronto con la soglia, decisione scritta di proseguire o fermarsi.

**Rischi.** Costo API separato dal piano Claude Code; campione troppo piccolo; benchmark pubblici che non si applicano a Caronte, che usa pochi tool per sessione.

**Cosa serve dall'utente.** Approvazione del compito di riferimento, del campione e della soglia, e il budget API.

## Fase 2: integrazione minima opt-in

**Obiettivo.** Rendere il percorso disponibile senza modificare il comportamento di default.

**Attività.**
- Skill `/indaga-ptc` che fa lanciare il runner dal coordinatore tramite Bash, quindi sotto GateGuard e RTK.
- Runner dentro una fase ICM con classe di routing dedicata, limitata ai modelli che riportano `capabilities.code_execution.supported`; Haiku 4.5 escluso.
- Disattivazione di default, attivazione solo da variabile esplicita.
- Telemetria propria del runner, scritta tramite record-telemetry, perché gli hook non vedono le chiamate interne al codice di code execution.
- Gestione di `allowed_callers` sul tool personalizzato, senza `strict`, `tool_choice` forzato o `disable_parallel_tool_use`.

**File toccati (previsti).** `tools/ptc-poc/ptc-runner.cjs`, skill in `.claude/skills/`, policy e file di routing in `.claude/routing/`, test dedicati.

**Criterio di accettazione.** Test mirati su default disattivato, rifiuto di Haiku 4.5, gestione del timeout di 270 secondi e dei `tool_use` con `caller` diretto, registrazione della telemetria. Ricevuta valida della fase ICM.

**Rischi.** Perdita di visibilità per hook, validatori e budget; nuova superficie di rete e chiave API nel runner.

**Cosa serve dall'utente.** Conferma della classe di routing e della variabile di attivazione.

## Fase 3: sicurezza

**Obiettivo.** Limitare l'executor al minimo indispensabile.

**Attività.**
- Executor in sola lettura con whitelist di percorsi, limite di dimensione dell'output, nessuna scrittura.
- Chiave solo da variabile d'ambiente, mai stampata né scritta su file.
- Runner bloccato quando l'isolamento dei subagenti è attivo, salvo consenso esplicito dell'utente.
- Errori e timeout dei tool restituiti come `tool_result` testuale.

**File toccati (previsti).** `tools/ptc-poc/ptc-runner.cjs`, test di sicurezza dedicati.

**Criterio di accettazione.** Test che dimostrano rifiuto di percorsi fuori whitelist, output oltre il limite, assenza della chiave nei log, blocco con isolamento attivo.

**Rischi.** Bypass della whitelist tramite percorsi simbolici; fuga della chiave tramite log o telemetria.

**Cosa serve dall'utente.** Definizione della whitelist e della regola di consenso per l'isolamento.

## Fase 4: distribuzione

**Obiettivo.** Rendere il percorso installabile nel kit senza regressioni.

**Attività.** Voci in `previous-files.json` con hash rigenerati, aggiornamento di `install.cjs`, `GUIDA.md`, test di installazione e test del kit.

**File toccati (previsti).** `previous-files.json`, `install.cjs`, `GUIDA.md`, test di installazione.

**Criterio di accettazione.** Installazione pulita, test del kit verdi, hash coerenti. Revisione del diff da parte dell'orchestratore e suite completa solo dopo la revisione.

**Rischi.** Hash non rigenerati; documentazione che descrive funzioni non verificate.

**Cosa serve dall'utente.** Approvazione del rilascio e del branch di lavoro.

## Rischi aperti

- Punti non verbatim della pagina (prezzi, retention, ZDR, benchmark) possono differire dalla verifica.
- Dati conservati fino a 30 giorni fuori dal perimetro locale.
- Perdita di visibilità per hook, validatori e budget sulle chiamate interne.
- Costo API separato e non incluso nel piano Claude Code.
- Gestione di chiave API e rete nel runner.

## Alternativa a costo zero

Opzione A: nessuna modifica e monitoraggio di Claude Code, in attesa che esponga la funzione. È la raccomandazione attuale. L'opzione C (esporre `fsr-mcp` con output compatto) è un miglioramento autonomo a basso costo, ma non è programmatic tool calling e non va presentata come tale.

## Decisione richiesta all'utente

Procedere con la Fase 0, oppure fermarsi all'opzione A? In caso di Fase 0, indicare la decisione scritta sulla policy di isolamento e la disponibilità della chiave API tramite canale sicuro.
