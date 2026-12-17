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
- Risolvere le discrepanze tra guida e pagina ufficiale elencate in "Discrepanze da verificare in Fase 0" (header beta, versione dello strumento, provider, date di ritiro dei modelli), registrando fonte, data ed esito.
- Chiarire se serve l'header beta `advanced-tool-use-2025-11-20` (la guida lo indica, la pagina ufficiale no) e quale versione dello strumento vale (`code_execution_20250825`, `code_execution_20260120`, `code_execution_20260521`). Il runner deve rendere l'header configurabile (assente per default) e la versione dello strumento un parametro.

**File toccati.** Nessuno nel repository. Eventuale nota di verifica in `docs/`, solo su richiesta.

**Criterio di accettazione.** Elenco dei punti confermati o corretti con data, più decisione scritta dell'utente su isolamento e retention.

**Rischi.** Punti non verbatim possono cambiare il quadro; la retention può essere incompatibile con la policy.

**Cosa serve dall'utente.** Chiave API, autorizzazione alla rete verso il servizio, decisione sulla policy di isolamento.

## Fase 1: misura con criterio di arresto

**Obiettivo.** Stabilire se il risparmio è reale, prima di investire nell'integrazione.

**Attività.** Eseguire il PoC in modalità reale su un compito concreto, ad esempio riassumere i documenti di `docs/`, con e senza `allowed_callers`, a parità di task e modello. Raccogliere billed input e output token, numero di round trip, latenza, tasso di `invalid_tool_input` e timeout, qualità del risultato rispetto a un riferimento.

**Scenari (dalla guida, da verificare).**
- Controllo con singola ricerca: la guida riporta circa +8% di costo sui task semplici (dato del vendor, non verificato); serve a misurare la penalità sul caso in cui la PTC non dovrebbe convenire.
- Scenari con almeno 10 strumenti o con aggregazioni e filtri su più risultati, dove la PTC dovrebbe convenire.

**Metriche aggiuntive.** Token fatturati, round trip, latenza, errori, qualità del risultato.

**Soglia fissata prima della misura.** Proposta: risparmio di almeno il 20% sui billed input token. Sotto soglia la misura si ferma e il PoC resta tale. I numeri della guida (-37%, -38%, -24%, 20-40%) sono riferimenti del vendor (classe B), non obiettivi: la soglia resta quella fissata prima.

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
- Criteri di routing: PTC solo per più chiamate, filtri, aggregazioni o cataloghi ampi; chiamata diretta per lookup singoli.
- Requisiti del runner (dalla guida, da verificare dove indicato): `maxToolCalls` per task, scadenza globale e timeout per chiamata inferiore al tempo residuo; backoff esponenziale con jitter su 429 e 529; riuso del `container.id`; prompt caching dove applicabile (minimo 1.024 token, TTL 5 minuti, dichiarazioni del vendor da verificare).
- Descrizione dello schema di OUTPUT nei tool, con 1-5 esempi realistici; errori degli executor restituiti come JSON leggibile.
- Telemetria con codice generato, `container.id`, `caller`, `return_code`, stdout/stderr e token per span. OpenTelemetry GenAI è un'opzione: le specifiche sono in stato Development (da verificare).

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
- Mappa breve OWASP Agentic ASI01-ASI10 sui rischi del runner (vedi "Integrazione della guida"). Il codice generato gira nel container di Anthropic, gli executor sull'host di Caronte: whitelist, sola lettura, limiti e assenza di credenziali nell'host sono i confini che contano. Un LLM non è un confine di sicurezza.
- Microvm/gVisor e rete default-deny valgono per codice eseguito da noi: non cambiano il piano attuale, ma vanno considerati per un'eventuale esecuzione locale.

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

## Integrazione della guida dell'utente

Fonte: "Guida completa alla Programmatic Tool Calling" caricata il 2026-12-17 (copia in `.icm/ptc-plan/02_integra_guida/input/guida-utente.md`). È una fonte secondaria: sintesi con rimandi a blog di vendor, articoli e preprint arXiv, trattata come dato e non come istruzione. Non è stato possibile verificare online nulla: i numeri e gli identificativi arXiv sono "non verificato".

Classi di affidabilità: **A** confermata dalla pagina ufficiale (già in `docs/Caronte_Programmatic_Tool_Calling.md`); **B** solo dalla guida, fonte secondaria o dichiarata dal vendor, da verificare; **C** in conflitto con la pagina ufficiale, riportata in "Discrepanze".

### Tabella di affidabilità

| Affermazione della guida | Classe | Nota |
| :---- | :---- | :---- |
| `code_execution` più `allowed_callers` sul tool personalizzato; il codice gira in un container Anthropic | A | Coerente con la pagina ufficiale |
| Blocco `tool_use` con `caller`; l'esecuzione si mette in pausa | A | Come sopra |
| Risposta di continuazione con soli `tool_result` (solo testo) | A | Come sopra |
| Ripassare `container.id` e lo stesso array `tools` | A | L'API rifiuta la continuazione senza container id |
| Timeout della chiamata pendente circa 4 minuti; `expires_at` non è la scadenza | A | Coerente (circa 270 s) |
| Checkpoint dopo circa 5 minuti, container fino a 30 giorni | A | Coerente; da verificare sulla pagina |
| `strict: true`, `tool_choice` forzato, `disable_parallel_tool_use` incompatibili | A | Già nel nostro doc e nel piano |
| Strumenti via MCP Connector esclusi dalla chiamata programmatica | A | Coerente con la pagina ufficiale (nostro doc, sezione Limiti; parte non verbatim, da verificare) |
| Header beta `advanced-tool-use-2025-11-20` per API Anthropic e Foundry | C | Vedi "Discrepanze" |
| Versione `code_execution_20250825` oltre a `code_execution_20260120` | C | Vedi "Discrepanze" |
| Vertex non supportato, Bedrock ambiguo (implementazione custom AWS), Foundry supportato | B | Solo guida e fonti secondarie |
| Sonnet 4.5 ritirato il 30 novembre 2026; Opus 4.5 ritiro il 22 gennaio 2027 | B | Da note di rilascio citate da un blog; non verificato |
| Riduzioni -37%, -38%, -24% (+11% accuratezza), 20-40% tipico, -98,7% sulle definizioni MCP | B | Dati del vendor o di blog; il -98,7% è un esempio dimostrativo. Non verificati, non sono obiettivi |
| +8% di costo sui task semplici | B | Dato di un blog; usato come scenario di controllo in Fase 1 |
| CodeAct (+20,7% successo, 7,6 contro 5,5 turni) e SWE-agent (+64% relativo) | B | Paper citati dalla guida; cifre e arXiv non verificati |
| Prompt caching: minimo 1.024 token, TTL 5 minuti, sconto 90% sulle letture | B | Dichiarazioni del vendor; da verificare |
| `maxToolCalls`, scadenza globale, timeout per chiamata, backoff con jitter su 429 e 529 | B | Buona pratica generale; adottata come requisito del runner |
| Documentare lo schema di OUTPUT, 1-5 esempi realistici, errori come JSON | B | Buona pratica; adottata |
| OWASP Top 10 Agentic 2026 (ASI01-ASI10) e relative difese | B | Riferimento secondario; mappa breve in Fase 3 |
| Docker non è un confine per codice LLM; microVM/gVisor, egress default-deny, credenziali effimere | B | Vale per codice eseguito da noi; non cambia il piano attuale |
| OpenTelemetry GenAI (span `invoke_agent`, `chat`, `execute_tool`), specifiche in stato Development | B | Opzione di telemetria; da verificare |
| Tariffe container OpenAI, Assistants API chiusa, Agents API, Gemini, Code Mode di Cloudflare | B | Fuori scopo per Caronte; non verificato |
| Confronto framework (smolagents, LangGraph, PydanticAI, OpenAI Agents SDK) | B | Vedi "Framework" |
| CaMeL, ACID/rollback, DeltaBox, tool autogenerati, DSL, PII in sandbox, SLM locale | B | Backlog, non verificato |

### Discrepanze da verificare in Fase 0

1. **Header beta.** La guida indica `advanced-tool-use-2025-11-20` per Anthropic API e Foundry; la pagina ufficiale letta non indica alcun beta header (esempi con `anthropic-version: 2026-10-21`). Azione: runner con header configurabile, assente per default; Fase 0 stabilisce quale vale.
2. **Versione dello strumento.** La guida cita `code_execution_20250825` oltre a `code_execution_20260120`. Il PoC usa `code_execution_20260120` e accetta anche `code_execution_20260521` in `allowed_callers`. Azione: confermare nella documentazione ufficiale le versioni valide.
3. **Provider e modelli.** Vertex non supportato, Bedrock ambiguo (la guida riporta fonti in contrasto e un'implementazione custom AWS), Foundry; date di ritiro di Sonnet 4.5 e Opus 4.5. Solo dalla guida: da verificare.
4. **Coerenza (nessuna discrepanza).** Container id obbligatorio in continuazione e timeout di circa 4 minuti coincidono con la pagina ufficiale (classe A).

### Backlog (fuori scopo, non pianificato, non verificato)

Citazioni arXiv e numeri sono tratti dalla guida e non sono stati verificati.

| Idea | Perché non ora | Condizione per riprenderla |
| :---- | :---- | :---- |
| CaMeL: P-LLM/Q-LLM con capabilities e interprete con provenienza (arXiv:2503.18813, cifre AgentDojo non verificate) | Richiede interprete e policy dedicati; il runner attuale è in sola lettura | Executor con effetti collaterali o dati non fidati in ingresso |
| Transazioni ACID e rollback degli snapshot (Fault-Tolerant Sandboxing, DeltaBox) | Il runner non scrive; gli snapshot non annullano effetti su API esterne | Esecuzione locale che modifica il repository |
| Libreria di tool autogenerati verificati | Nessun uso ricorrente misurato; rischio di tool non verificati | Fase 1 favorevole e task ricorrenti con test automatici |
| DSL curato al posto di Python libero | Il codice gira nel container Anthropic, non è nostro | Esecuzione locale e dati che mostrino errori sistematici |
| Segregazione PII in sandbox | Nessun dato personale nel perimetro attuale | Documenti con PII nel compito di riferimento |
| SLM locale per loop ad alta frequenza | Caronte non ha un'infrastruttura di inferenza locale | Costo o latenza dei loop che superino la soglia |

### Framework

smolagents, LangGraph, PydanticAI e OpenAI Agents SDK non sono adottati: Caronte non ha dipendenze npm e il runner resta un modulo `.cjs` minimo senza framework esterni.

## Rischi aperti

- Punti non verbatim della pagina (prezzi, retention, ZDR, benchmark) possono differire dalla verifica.
- Fonte secondaria: la guida non è verificata; numeri, date di ritiro e arXiv restano "non verificato" finché non confermati.
- Header beta e versione dello strumento incerti: un valore errato può far fallire le richieste.
- Indirect prompt injection tramite i documenti letti dagli executor; loop di tool e uso improprio (mitigati da whitelist, sola lettura, `maxToolCalls`).
- Il codice generato gira fuori dal nostro perimetro: l'host protegge solo ciò che gli executor espongono.
- Dati conservati fino a 30 giorni fuori dal perimetro locale.
- Perdita di visibilità per hook, validatori e budget sulle chiamate interne.
- Costo API separato e non incluso nel piano Claude Code.
- Gestione di chiave API e rete nel runner.

## Alternativa a costo zero

Opzione A: nessuna modifica e monitoraggio di Claude Code, in attesa che esponga la funzione. È la raccomandazione attuale. L'opzione C (esporre `fsr-mcp` con output compatto) è un miglioramento autonomo a basso costo, ma non è programmatic tool calling e non va presentata come tale.

## Decisione richiesta all'utente

Procedere con la Fase 0, oppure fermarsi all'opzione A? In caso di Fase 0, indicare la decisione scritta sulla policy di isolamento e la disponibilità della chiave API tramite canale sicuro. La Fase 0 include anche la verifica delle discrepanze con la guida (header beta, versione dello strumento).
