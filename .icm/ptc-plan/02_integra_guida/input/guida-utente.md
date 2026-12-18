# **Guida completa alla Programmatic Tool Calling per agenti di sviluppo AI: da zero a cento**

La **Programmatic Tool Calling (PTC)** è il cambio di paradigma con cui un agente di intelligenza artificiale smette di chiamare gli strumenti uno alla volta tramite messaggi JSON e inizia invece a **scrivere un vero programma** (in Python o JavaScript) che coordina più strumenti in parallelo, usa cicli e condizioni, elabora i dati grezzi in una scatola chiusa (*sandbox*) e restituisce al modello solo il risultato finale pulito  
1  
. Se vuoi immaginare la differenza senza tecnicismi, pensa a un assistente che deve controllare 2.000 scontrini: nel metodo classico ti telefona 2.000 volte leggendoti ogni riga a voce; nella PTC scrive una formula in un foglio di calcolo, la fa eseguire in un secondo e ti richiama una sola volta per dirti il totale e chi ha sforato il budget  
2  
.  
Questo documento raccoglie ciò che serve per progettare, sviluppare, mettere in sicurezza e monitorare la PTC dentro un tuo agente di sviluppo AI, partendo da zero fino alle idee più avanzate e contro-intuitive emerse dalla ricerca accademica — comprese quelle "sotto il 10% di soglia di probabilità", cioè le architetture non convenzionali poco presenti nei tutorial standard ma decisive per sicurezza, *rollback* e scalabilità  
4  
. Le informazioni si basano su documentazione ufficiale aggiornata al 2026 (Anthropic, OpenAI, Google, Cloudflare, OWASP, OpenTelemetry, NIST) e articoli scientifici *peer-reviewed* o *preprint* arXiv: dove un dato proviene da un singolo esempio dimostrativo, da un blog di un fornitore o da una fonte secondaria anziché da un benchmark indipendente, lo segnalerò esplicitamente  
7  
.

## **Da zero a cento: perché esiste la Programmatic Tool Calling**

Per capire perché la PTC sia così importante, bisogna prima vedere dove si rompe il modello tradizionale. Quando un agente AI usa il *function calling* classico, ogni interazione è un botta e risposta: il modello chiede di eseguire uno strumento, la tua applicazione lo esegue, il risultato intero viene copiato nella memoria a breve termine del modello (la *context window*), il modello ragiona di nuovo e fa un'altra chiamata  
10  
. Il guaio è che quella memoria costa denaro, rallenta la risposta e si riempie in fretta: ogni turno successivo deve rileggere *tutto* ciò che è successo nei turni precedenti, quindi i token in ingresso crescono rapidamente man mano che l'agente fa passi  
9  
. Inoltre, i modelli linguistici sono manipolatori "a perdita di qualità" quando devono copiare o filtrare grandi tabelle di dati riga per riga, mentre il codice eseguito da un computer lo fa con precisione deterministica  
12  
.  
La dimostrazione scientifica di riferimento è il paper *peer-reviewed* **CodeAct** (*Executable Code Actions Elicit Better LLM Agents*, Wang et al., ICML 2024, arXiv:2402.01030)  
13  
. I ricercatori hanno unificato tutte le azioni di un agente dentro un unico spazio: codice Python eseguibile  
14  
. Python è stato scelto perché i modelli lo hanno visto estesamente in addestramento, supporta nativamente cicli (for, while), condizioni (if/else), variabili, gestione errori (try/except) e librerie esterne, e produce messaggi di errore in linguaggio quasi naturale (*traceback*) che permettono all'agente di leggere il proprio sbaglio e correggersi da solo  
15  
. Secondo la revisione tecnica dello studio, nel benchmark M³ToolEval CodeAct ha registrato un **miglioramento assoluto del 20,7% nel tasso di successo** rispetto alle chiamate JSON o testuali, scendendo in media da **7,6 turni (JSON) e 7,7 (Testo) a 5,5 turni** — una riduzione intorno al 30%  
15  
.  
Subito dopo, un altro lavoro *peer-reviewed* fondamentale — **SWE-agent** (*Agent-Computer Interfaces Enable Automated Software Engineering*, Yang et al., NeurIPS 2024, arXiv:2405.15793) — ha mostrato un principio complementare: non conta solo il modello, ma come progetti la sua interfaccia verso il computer (*Agent-Computer Interface*, ACI)  
18  
. Dotare GPT-4 Turbo di un'interfaccia progettata su misura per gli LLM ha portato a un **incremento relativo del 64%** rispetto all'uso di una semplice shell Linux, risolvendo il 12,47% dell'intero test set SWE-bench (286/2.294), il 18,00% dello split Lite (54/300) e raggiungendo l'88,3% pass@1 su HumanEvalFix  
18  
.

### **Quando la PTC conviene davvero (e quando ti fa spendere di più)**

Qui serve onestà ingegneristica: la PTC **non** conviene per ogni chiamata. L'aggiunta di un ambiente di esecuzione codice introduce un sovraccarico iniziale che si ripaga solo quando il lavoro coinvolge più chiamate, filtri o dati voluminosi  
2  
. Nota anche che non esistono ancora benchmark indipendenti standardizzati che confrontino tutti i fornitori a parità di task: i numeri attualmente circolanti provengono in gran parte da report e post dei vendor (ripresi da guide tecniche di settore)  
7  
.

| Scenario / Fonte | Riduzione token o costo | Accuratezza / Passi | Caveat metodologico |
| :---- | :---- | :---- | :---- |
| Task di ricerca complessi (Anthropic, nov. 2025, riportato da SobaLabs) 20 | Da 43.588 a 27.297 token in media (-37%) 20 | Miglioramento sulla gestione di grandi contesti 2 | Dato dichiarato dal fornitore nel post di lancio 20 |
| Caricamento definizioni MCP (Anthropic, nov. 2025\) 7 | Da 150.000 a 2.000 token (-98,7%) 22 | Caricamento *on-demand* degli strumenti 23 | Esempio dimostrativo del meccanismo, **non** benchmark rappresentativo 7 |
| Test browser: Playwright CLI vs MCP (Microsoft, riportato da ego.app) 8 | Da 114.000 a 27.000 token per test 8 | Stesso task e stesso browser, trasporto diverso 8 | Misura riportata nelle release note del fornitore 8 |
| Agente con 75 strumenti (Anthropic, riportato da Blocks.ai/Baohua) 21 | Circa \-38% di token input fatturati 21 | Nessun calo di accuratezza 21 | Dato pubblicato dal fornitore 21 |
| Ricerca BrowseComp / DeepSearchQA (Anthropic, riportato da Baohua) 24 | \-24% di token in input 24 | \+11% di accuratezza media 24 | Dato pubblicato dal fornitore 24 |
| Richieste di produzione con 10–49 strumenti (Anthropic docs, via SobaLabs) 20 | Risparmio tipico del 20–40% 20 | Stabile o migliore 20 | Intervallo tipico dichiarato in documentazione 20 |
| Task semplici (1–2 chiamate per turno, via Blocks.ai) 21 | **\+8% di costo** rispetto alla chiamata diretta 21 | Stessa accuratezza 21 | Contro-prova decisiva: **non** usare PTC per lookup singoli 3 |

Il succo pratico è limpido: usa la chiamata diretta (*direct tool calling*) quando basta una sola ricerca, quando ogni singolo risultato richiede un giudizio creativo del modello o quando devi preservare approvazioni puntuali e citazioni native  
3  
. Usa la PTC quando devi filtrare, incrociare, ordinare, deduplicare o aggregare più risultati, oppure quando devi orchestrare 10 o più strumenti  
3  
.

## **Come funziona tecnicamente nelle API ufficiali (2025–2026)**

Nel corso del 2025 e del 2026 i principali provider hanno integrato la PTC o architetture equivalenti nei propri ecosistemi  
1  
. Vediamo come funzionano sotto il cofano e quali vincoli ufficiali fanno fallire le integrazioni in produzione.

### **Anthropic Claude API: flusso, container e limiti rigidi**

Nell'API di Anthropic abiliti la PTC in due mosse: includi lo strumento code\_execution (es. code\_execution\_20250825 o code\_execution\_20260120) nell'array tools, e aggiungi il campo allowed\_callers agli strumenti che vuoi rendere chiamabili dal codice Python generato dal modello  
1  
. Quando Claude decide di orchestrarli, scrive uno script asincrono Python che viene eseguito in un container gestito da Anthropic; ogni volta che lo script chiama una tua funzione (await query\_database(...)), l'esecuzione **si mette in pausa** e l'API ti restituisce un blocco tool\_use contenente il campo caller (che identifica la versione di code\_execution e il tool\_id della sessione di esecuzione)  
1  
. Tu esegui la funzione sul tuo server e restituisci il risultato; il container riprende l'esecuzione senza fare un nuovo giro di campionamento LLM finché lo script non termina e stampa il risultato finale  
1  
.  
Ecco un esempio illustrativo della definizione di uno strumento abilitato alla PTC secondo lo schema documentato da Anthropic:

```py
tools = [
    {"type": "code_execution_20260120", "name": "code_execution"},
    {
        "name": "query_database",
        "description": (
            "Esegue una query SQL in sola lettura sul database vendite. "
            "Restituisce una lista JSON di oggetti: "
            "[{'customer_id': str, 'revenue': float}]."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "sql": {"type": "string", "description": "Query SQL SELECT"}
            },
            "required": ["sql"]
        },
        "allowed_callers": ["code_execution_20260120"]
    }
]
```

Per evitare errori 400 o timeout silenziosi, devi rispettare cinque vincoli documentati  
1  
:

1. **Messaggio di risposta solo** tool\_result**:** quando rispondi a una chiamata programmatica in attesa, il messaggio con role: "user" deve contenere esclusivamente blocchi tool\_result (nessun testo aggiuntivo prima o dopo), e il loro contenuto deve essere solo testo o stringa  
2. 1  
3. .  
4. **Stato del container e array** tools**:** nella richiesta di continuazione devi ripassare sempre il container.id ricevuto nella risposta in pausa e **lo stesso identico array** tools  
5. 1  
6. .  
7. **Timer reali vs** expires\_at**:** il codice in attesa scade dopo circa **4 minuti** (TimeoutError) — non usare il timestamp expires\_at come scadenza perché cade *dopo* quel timeout  
8. 1  
9. . Dopo circa 5 minuti di inattività il container viene salvato (*checkpointed*) ed è ripristinabile fino a 30 giorni dalla creazione  
10. 1  
11. .  
12. **Incompatibilità dichiarate:** gli strumenti con strict: true (structured outputs rigidi) **non** sono supportati con la PTC, quindi la validazione JSON va comunque eseguita lato applicazione  
13. 1  
14. . Non puoi forzare una chiamata PTC con tool\_choice, disable\_parallel\_tool\_use: true non è compatibile, gli schemi ricorsivi/ciclici vanno evitati e gli strumenti collegati tramite MCP Connector sono esclusi dalla chiamata programmatica gestita  
15. 1  
16. .  
17. **Disponibilità provider e ciclo di vita dei modelli:** Anthropic API e Microsoft Foundry usano l'header beta advanced-tool-use-2025-11-20, mentre Google Cloud Vertex AI non è supportato  
18. 29  
19. . Su **Amazon Bedrock** le fonti riportano una discrepanza: la documentazione LiteLLM assegna lo stesso header beta anche a Bedrock  
20. 30  
21. , mentre una guida tecnica indipendente limita la funzione nativa ad API e Foundry  
22. 29  
23. ; inoltre, il blog ufficiale AWS documenta un'implementazione personalizzata basata su uno strumento execute\_code in modalità *single* (stateless) o *loop* (sessione persistente) con le descrizioni dei tool nel system prompt  
24. 31  
25. . Quanto ai modelli, secondo le note di rilascio citate da SobaLabs, Sonnet 4.5 è stato ritirato il 30 novembre 2026 e Opus 4.5 è deprecato con ritiro previsto il 22 gennaio 2027  
26. 20  
27. .

### **OpenAI, Google Gemini e "Code Mode" per MCP**

Nel mondo OpenAI, la vecchia Assistants API è stata chiusa definitivamente il **26 agosto 2026** e sostituita dalla **Responses API** e dalla **Agents API** (in beta pubblica dal 10 settembre 2026\)  
25  
. La PTC ufficiale di OpenAI lascia che il modello scriva ed esegua **JavaScript** per coordinare gli strumenti in parallelo con cicli, condizioni e risultati intermedi mantenuti nel runtime ospitato  
3  
. Nella Responses API i container per Code Interpreter / Hosted Shell sono tariffati a sessioni da 20 minuti: \$0,03 (1 GB), \$0,12 (4 GB), \$0,48 (16 GB) e \$1,92 (64 GB)  
32  
. Con l'Agents API puoi scegliere se eseguire la sandbox sui server OpenAI, sulla tua infrastruttura o su partner come Cloudflare, Modal, E2B, Oracle o Vercel  
25  
.  
Google si muove invece attraverso client.interactions.create (supportando chiamate parallele e composizionali, con modalità tool\_choice come auto, any, none e validated, e l'obbligo di ripassare l'array tools a ogni turno) e il framework ADK 2.0 basato su grafi  
25  
.  
Infine, se usi il **Model Context Protocol (MCP)**, merita attenzione il **Code Mode di Cloudflare**  
34  
. Invece di esporre al modello oltre 2.500 definizioni di endpoint OpenAPI (che saturerebbero il contesto), il server MCP di Cloudflare espone solo **due strumenti** — search() ed execute(), per circa 1.000 token complessivi  
34  
. Il modello scrive JavaScript contro un oggetto spec (con tutti i \$ref pre-risolti) per scoprire gli endpoint necessari, e poi invoca codemode.\<funzione\>() dentro un DynamicWorkerExecutor isolato (Cloudflare Workers isolate), che instrada internamente le chiamate agli handler MCP originali senza modificare il server sottostante  
34  
.

## **Framework di sviluppo per costruire la tua PTC**

Non devi necessariamente scrivere l'intero ciclo agente da zero. Nel 2026 esistono quattro approcci principali, distinti da una scelta filosofica chiara: **vincolare l'ambiente** (lasciando libertà al codice) oppure **vincolare il comportamento** (con un grafo esplicito)  
36  
.

| Framework | Paradigma principale | Punto di forza chiave | Gestione PTC e sicurezza | Ideale per |
| :---- | :---- | :---- | :---- | :---- |
| **smolagents** (Hugging Face, Apache 2.0) 37 | *Code-first* (CodeAgent scrive ed esegue Python) 36 | Core di circa 1.000 righe, poche astrazioni, \~30% di passi in meno dichiarati 37 | Esecuzione sandbox via E2B o Docker; supporto forte a LLM locali 37 | Team ricerca, agenti compatti di sviluppo, prototipi veloci 39 |
| **LangGraph** 36 | Grafo di stati (StateGraph, nodi e archi espliciti) 36 | Persistenza via checkpoint, *human-in-the-loop* (HITL), debugging e replay 36 | Sicurezza *intrinseca*: l'agente segue solo gli archi predefiniti 36 | Workflow enterprise multi-agente con audit e stati lunghi 36 |
| **PydanticAI** 38 | Loop *type-safe* con type hint Python 38 | Validazione strutturata garantita su input, output e tool call 38 | Controllo rigoroso dei dati; si integra con OpenTelemetry/Langfuse 41 | Pipeline dove i tipi di dato e gli schemi non possono fallire 38 |
| **OpenAI Agents SDK** (Py 0.24.0 / TS 0.22.0) 43 | *Handoff* espliciti tra agenti, code-first 40 | Integrazione nativa con Responses/Agents API e sandbox partner 25 | Controllo di timeout/budget nativo nello stack OpenAI 11 | Team già impegnati sull'ecosistema OpenAI 38 |

Se stai costruendo un tuo agente di sviluppo AI da zero per avere pieno controllo, la combinazione più pulita è un orchestratore leggero (in stile smolagents o diretto sulle API) dentro cui innesti validazione Pydantic sui confini degli strumenti e checkpoint di stato per i task lunghi  
36  
.

## **Best practice di ingegneria per la produzione**

Una PTC funziona bene quanto le "istruzioni operative" che fornisci al modello. Innanzitutto, progetta **strumenti atomici e pensati per le macchine**: evita funzioni tuttofare e restituisci JSON compatto e strutturato anziché frasi discorsive pensate per umani  
24  
. Ancora più importante è documentare lo **schema di output**, non solo l'input: nella PTC il modello non legge la risposta direttamente, ma scrive codice che fa json.loads(...) e accede alle chiavi del dizionario; se ometti nomi e tipi dei campi nella descrizione, lo script generato andrà in errore  
1  
.  
Per eliminare le ambiguità residui, aggiungi da **1 a 5 esempi realistici** (*Tool Use Examples*) usando dati verosimili (mai "string" o "value") e coprendo casi minimi, parziali e completi  
2  
. Un piccolo ritocco descrittivo può correggere comportamenti sistematici: quando Anthropic lanciò il web search di Claude, si accorse che il modello aggiungeva inutilmente "2025" alle query degradando i risultati, e risolse semplicemente chiarendo la descrizione dello strumento  
44  
. Inoltre, cattura le eccezioni *dentro* i tuoi strumenti e restituisci un JSON di errore chiaro così che il blocco try/except scritto dal modello possa gestire il problema e riprovare in autonomia  
24  
.  
Sul fronte operativo, imposta sempre un **numero massimo di chiamate ai tool per task**, una scadenza globale e un timeout per ogni singola chiamata inferiore al tempo residuo  
11  
. Gestisci gli errori HTTP 429 (rate limit) e 529 (sovraccarico) con *exponential backoff* e jitter, monitorando gli header di consumo  
10  
. Infine, per abbattere costi e latenza sui prompt lunghi e stabili, combina il riutilizzo del container.id (che conserva DataFrame e file intermedi tra richieste correlate) con il *prompt caching* (su Anthropic: minimo 1.024 token identici, TTL effimero di 5 minuti e sconto del 90% dichiarato sulle letture da cache rispetto all'input non in cache)  
24  
.

## **Sicurezza e isolamento: perché un LLM non è un confine di sicurezza**

La regola d'oro dell'ingegneria degli agenti nel 2026 è semplice: **un modello linguistico non può mai essere il tuo confine di sicurezza**  
46  
. Qualsiasi testo esterno che l'agente legge (email, issue GitHub, commenti nel codice, pagine web) può nascondere un'istruzione malevola (*prompt injection* indiretta) che dirotta lo script  
47  
. Il riferimento internazionale è la **OWASP Top 10 for Agentic Applications 2026** (pubblicata il 9 dicembre 2025), che diventa ancora più rilevante in vista dell'EU AI Act (i cui articoli 14 e 15 su supervisione umana e cybersicurezza si applicano ai sistemi ad alto rischio dal 2 dicembre 2027\)  
50  
.

| Codice OWASP 2026 | Rischio | Come colpisce una PTC | Difesa architetturale minima |
| :---- | :---- | :---- | :---- |
| **ASI01** | Agent Goal Hijack 47 | Un file o ticket letto dallo script cambia l'obiettivo dell'agente 48 | Isolamento istruzioni/dati e conferma umana su azioni sensibili 48 |
| **ASI02** | Tool Misuse & Exploitation 52 | Loop infiniti di chiamate o concatenazione distruttiva di tool legittimi 48 | Profili *least-privilege*, limiti di tasso e validazione parametri 48 |
| **ASI03** | Identity & Privilege Abuse 52 | Token a lunga durata rubati o usati oltre lo scopo dell'utente 48 | Credenziali temporanee (*short-lived*), scope per task, separazione lettura/scrittura 48 |
| **ASI04** | Supply Chain Compromise 51 | Server MCP o dipendenze Python compromesse a runtime (es. CVE-2025-6514, CVSS 9.6) 48 | AIBOM, pinning delle versioni e verifica firme/provenienza 48 |
| **ASI05** | Unexpected Code Execution (RCE) 51 | Lo script generato evade la sandbox o esegue comandi sull'host 47 | microVM o gVisor \+ *egress* bloccato di default 48 |
| **ASI06** | Memory & Context Poisoning 52 | Memoria persistente o RAG avvelenata che devia le sessioni future 48 | Scritture di memoria validate e contesto effimero di default 48 |
| **ASI07** | Insecure Inter-Agent Communication 51 | Messaggi tra agenti falsificati o intercettati per ereditare fiducia 48 | Autenticazione mutua e messaggi firmati sui canali inter-agente 48 |
| **ASI08** | Cascading Failures 47 | Un errore in uno script si propaga ad altri agenti o servizi 47 | *Circuit breaker* e separazione netta tra ambienti dev e prod 48 |
| **ASI09** | Human-Agent Trust Exploitation 51 | Spiegazioni persuasive usate per ottenere approvazione umana a azioni dannose 47 | Conferma esplicita che mostra l'azione grezza e verifica indipendente 48 |
| **ASI10** | Rogue Agents 47 | Agente compromesso che agisce fuori scope con chiamate apparentemente valide 48 | Baseline comportamentale, owner definito e *kill switch* testato 48 |

### **Scegliere la sandbox giusta (e non usare un semplice Docker)**

Un errore frequente è eseguire codice scritto da un'AI dentro un normale container Docker. Un container standard **condivide il kernel del sistema operativo host**: una singola vulnerabilità del kernel (come runc CVE-2024-21626, CVSS 8.6) può trasformarsi in una fuga completa verso la macchina ospitante  
54  
. Per codice non fidato generato da un LLM servono **quattro confini di difesa**  
54  
: isolamento di calcolo, rete in uscita bloccata di default (*default-deny egress*, bloccando esplicitamente l'endpoint di metadati cloud 169.254.169.254 e consentendo solo una *allowlist* FQDN), credenziali effimere (federazione OIDC, IRSA o Workload Identity revocabili in meno di un minuto, mai chiavi API statiche montate nella sandbox) e approvazione umana per le azioni irreversibili  
54  
.

| Tecnologia di isolamento | Come isola | Avvio tipico | Pro / Contro per PTC | Esempi di piattaforme |
| :---- | :---- | :---- | :---- | :---- |
| **microVM** (Firecracker) 54 | Virtualizzazione hardware (KVM) \+ kernel guest separato per ogni sandbox 55 | \~80–200 ms (con snapshot pre-riscaldati) 54 | Massima compatibilità e isolamento contro bug del kernel 55 | E2B (open-source Apache 2.0, self-hostable), Fly.io, Vercel Sandbox, AWS Bedrock AgentCore 54 |
| **User-space kernel** (gVisor) 54 | Intercetta le syscall tramite Sentry in user-space 55 | \~100 ms 55 | Ottimo compromesso con supporto GPU; ABI incompleta per alcuni tool 54 | Modal, GKE Sandbox 54 |
| **Container standard** (Docker/runc) 54 | Solo namespace Linux, kernel condiviso 54 | Pochi millisecondi | **Non sicuro** per codice scritto dall'LLM; adatto solo a codice revisionato dal tuo team 54 | Docker locale base |

Ricorda infine una distinzione cruciale nelle revisioni di conformità del 2026: **dove gira la sandbox è diverso da dove gira il loop dell'agente**  
25  
. Anche se ospiti il container dei file sul tuo server in Europa, se il loop dell'agente gira nel cloud del fornitore, la trascrizione dei ragionamenti del modello transita comunque verso quel cloud  
25  
. Sul piano degli standard pubblici, nel febbraio 2026 anche NIST e CAISI hanno avviato la *AI Agent Standards Initiative* per promuovere standard tecnici interoperabili e sicuri per gli agenti  
56  
.

## **Idee sotto la soglia del 10% di probabilità: la frontiera peer-reviewed**

Quando leggi una guida convenzionale sulla PTC, quasi sempre trovi lo stesso consiglio: *"fai scrivere Python al modello e fallo girare in E2B"*. Se però scendiamo sotto quella risposta ovvia ed esaminiamo la letteratura *peer-reviewed* e i *preprint* più avanzati del 2025–2026, emergono architetture meno note che risolvono i problemi strutturali degli agenti di sviluppo.

### **1\. CaMeL: sconfiggere la Prompt Injection per costruzione**

In un articolo di Google DeepMind ed ETH Zurich — **CaMeL** (*Defeating Prompt Injections by Design*, Debenedetti et al., arXiv:2503.18813, presentato a IEEE SaTML 2026\) — gli autori cambiano prospettiva: invece di addestrare l'LLM a ignorare i comandi nascosti nei dati, progettano un ambiente in cui quelle iniezioni non possono produrre violazioni di policy  
4  
. Immagina due ruoli separati: un **LLM Privilegiato (P-LLM)** che legge solo la richiesta dell'utente e scrive il piano in Python senza mai toccare dati esterni non fidati, e un **LLM in Quarantena (Q-LLM)** che legge email o file esterni per estrarre campi strutturati ma è privo del permesso di chiamare qualsiasi tool  
4  
. Un interprete Python personalizzato esegue lo script attaccando **etichette di provenienza (*capabilities*)** a ogni variabile: se un attacco tenta di infiltrare un file riservato verso un destinatario non autorizzato, la policy blocca la chiamata prima che avvenga  
4  
. Su AgentDojo, CaMeL risolve il **67%** dei task (versione v1) e il **77%** (versione v2 / SaTML 2026\) con garanzie contro violazioni di policy, contro l'84% di un sistema privo di difese  
4  
. I compromessi reali restano significativi: bisogna scrivere e mantenere le policy, troppe richieste di approvazione generano *user fatigue*, e CaMeL non copre attacchi che non alterano il flusso di controllo o dati (come il social engineering)  
59  
.

### **2\. Transazioni ACID e rollback al millisecondo per il codice**

Un agente di sviluppo che modifica file, installa pacchetti e lancia test può danneggiare il repository in un attimo. La ricerca *Fault-Tolerant Sandboxing for AI Coding Agents* (Yan, arXiv:2512.12806) tratta ogni chiamata a un tool come una **transazione ACID**: se la policy la classifica *Unsafe* viene bloccata; se è *Uncertain*, si crea uno snapshot prima dell'esecuzione; se esce con codice di errore, si ripristina automaticamente lo stato pulito  
5  
.

| Meccanismo di rollback | Latenza checkpoint | Latenza ripristino (rollback) | Stato salvato | Note tecniche |
| :---- | :---- | :---- | :---- | :---- |
| shutil.copytree (baseline) 63 | 100 ms – 10 s 63 | 100 ms – 10 s 63 | Solo filesystem 63 | Nel prototipo di Yan: sovraccarico del 14,5% (\~1,82 s su repo da 250 MB) e 100% di rollback riusciti 62 |
| git worktree / stash 63 | 100 ms – 1 s 63 | 100 ms – 1 s 63 | Solo filesystem 63 | Non salva lo stato dei processi in RAM 63 |
| Snapshot VM Firecracker 63 | 200 ms – 2 s 63 | 120 – 700 ms 63 | Processi (+ FS opzionale) 63 | Amplificazione di scrittura dell'intera VM 63 |
| **E2B** (benchmark DeltaBox v3) 64 | 1.072,0 ms (v2 riporta \~4 s/GiB) 63 | 424,7 ms 64 | Filesystem \+ Processi 64 | Snapshot a livello VM 63 |
| **CubeSandbox** (benchmark DeltaBox v3) 64 | 839,8 ms 64 | 643,9 ms 64 | Filesystem \+ Processi 64 | Amplificazione O(VM) 64 |
| **DeltaBox** (Dong et al., arXiv:2605.22781v3) 6 | **10,83 ms** (nascosti sotto l'inferenza) 6 | **1,86 ms** (media) 6 | Filesystem \+ Processi 64 | Salva solo i *delta* da 4 KB con condivisione memoria 64 |

Nello stesso filone, **CARE** (arXiv:2607.21642) propone un filtro statico pre-esecuzione per i comandi shell  
67  
, mentre **Kairos** applica il controllo transazionale al confine di sistema riducendo il successo degli attacchi su AgentDojo dal **47,0% al 2,7%**  
68  
. Resta un limite aperto fondamentale: gli snapshot del filesystem proteggono il disco locale, ma **non** annullano effetti collaterali su API esterne dotate di stato (come una email già inviata o un comando DELETE in produzione)  
62  
.

### **3\. Sintesi autonoma di tool riusabili (*Tool User* → *Tool Creator*)**

Un'idea spesso trascurata è usare la PTC non solo per risparmiare token oggi, ma per accumulare competenze procedurali nel tempo. Dal filone inaugurato da **Voyager** (Wang et al., 2023/2024), **CREATOR**, **LATM** e **ToolMaker** (Wölflein et al., 2025\) fino ai lavori del 2026 come arXiv:2601.07641 e arXiv:2601.12538, il meccanismo è la **evoluzione procedurale**: quando l'agente scrive e verifica una funzione atomica contro un test o *ground truth*, la registra in una libreria persistente da recuperare dinamicamente in futuro  
69  
. In uno di questi esperimenti il sistema ha costruito autonomamente una libreria verificata di **925 tool atomici** allineati al dominio  
71  
. Per un agente di sviluppo significa trasformare patch, script di parsing e controlli ricorrenti in strumenti permanenti riutilizzabili.

### **4\. Tre ulteriori frontiere: DSL curati, privacy in-sandbox e SLM locali**

Altre tre idee emergenti completano il quadro tecnico. La prima riguarda il linguaggio di azione: sebbene CodeAct dimostri l'efficacia di Python libero, esperimenti recenti (arXiv:2610.28311) mostrano che in contesti specifici un **linguaggio di dominio (DSL) curato** può superare sia le chiamate dirette sia Python generico, restringendo lo spazio degli errori possibili  
72  
. La seconda è la **segregazione dei dati sensibili (PII)**: elaborando fogli clienti, transazioni o trascrizioni lunghe dentro la sandbox, email e dati personali possono fluire da un sistema all'altro senza mai entrare nel contesto del modello, che riceve soltanto riepiloghi aggregati e anonimizzati  
12  
. La terza è l'uso di **modelli piccoli locali (SLM)** per i loop ad alta frequenza: nello studio *Fault-Tolerant Sandboxing* (arXiv:2512.12806) si osserva che centinaia di cicli *Observe → Think → Act* verso il cloud accumulano latenza e problemi di sovranità dei dati, mentre un SLM locale (ad esempio basato su architettura MoE) può offrire inferenza sub-secondo, operatività *air-gapped* e costi fissi  
5  
.

## **Osservabilità e debugging con OpenTelemetry GenAI**

Quando l'agente scrive codice che richiama dieci strumenti dentro una sandbox, senza tracciamento standard non hai visibilità su cosa stia succedendo  
74  
. La risposta neutrale rispetto ai fornitori (progetto CNCF) sono le **OpenTelemetry Semantic Conventions for Generative AI**  
75  
. Due fatti aggiornati al 2026 contano in produzione: il **12 giugno 2026** (release v1.42.0) tutte le specifiche gen\_ai.\* sono state spostate nel repository dedicato semantic-conventions-genai, e restano in stato **Development** (i nomi dei campi possono quindi subire modifiche prima della stabilizzazione)  
9  
.  
La traccia di un agente PTC forma un albero gerarchico leggibile: in cima sta lo span invoke\_agent, con figli chat \<modello\> per ogni chiamata LLM ed execute\_tool \<nome\_tool\> per ogni strumento invocato  
9  
. Attraverso i server MCP, il contesto di traccia viaggia nel campo JSON-RPC params.\_meta, non solo negli header HTTP  
9  
. Per motivi di privacy e dimensione dei payload, prompt, definizioni dei tool, argomenti e risultati sono attributi **Opt-In** che possono essere registrati come eventi separati a severità DEBUG (livello 5\) anziché come attributi indicizzati  
9  
. Per una PTC robusta registra sempre in modo immutabile il codice generato, il container.id, il campo caller, il codice di uscita (return\_code), stdout/stderr e il conteggio dei token per span  
1  
. Per verificare che la tua telemetria rispetti il contratto, puoi validarla con **OpenTelemetry Weaver**  
77  
.

## **Roadmap operativa: da zero a produzione in cinque passi**

Per trasformare questi concetti in un sistema funzionante senza sovraccaricarti di complessità, procedi a strati progressivi:

1. **Routing intelligente:** non attivare la PTC su ogni richiesta; usala per task con più chiamate, loop, aggregazioni o cataloghi ampi (10+ strumenti), lasciando in chiamata diretta i lookup singoli dove la PTC può costare circa l'8% in più  
2. 3  
3. .  
4. **Progetta l'ACI prima del prompt:** crea tool atomici con JSON compatto e schema di *output* documentato in dettaglio, aggiungi 1–5 esempi realistici per i casi ambigui, valida sempre gli argomenti lato server (ricordando che strict: true non vale nella PTC) e gestisci le eccezioni restituendo errori JSON leggibili  
5. 2  
6. .  
7. **Metti in sicurezza la sandbox:** esegui il codice generato dentro una microVM (Firecracker/E2B) o gVisor con rete *default-deny*, allowlist FQDN, blocco di 169.254.169.254, token OIDC temporanei e conferma umana sulle azioni distruttive o irreversibili  
8. 53  
9. .  
10. **Accendi la telemetria:** strumenta il loop con OpenTelemetry GenAI (invoke\_agent, chat, execute\_tool), monitora i timeout (restando ben sotto il limite di \~4 minuti per le chiamate programmatiche in attesa) e riutilizza il container.id quando serve stato persistente  
11. 1  
12. .  
13. **Aggiungi la frontiera dove serve:** introduci snapshot e *rollback* transazionali per le modifiche rischiose sul repository (valutando approcci delta come DeltaBox), separa P-LLM e Q-LLM in stile CaMeL per i dati esterni non fidati e salva in una libreria versionata solo le funzioni Python verificate da test automatici  
14. 4  
15. .

Con questa architettura hai tutto ciò che serve — dalle basi fino alle idee di frontiera — per costruire un agente di sviluppo che orchestri i propri strumenti in modo rapido, economico, osservabile e sicuro.

#### **Bibliografia**

1. Programmatic tool calling \- Claude Platform Docs, [https\://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling](https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling)  
2. Introducing advanced tool use for Claude \- Anthropic, [https\://www\.anthropic.com/research/advanced-tool-use](https://www.anthropic.com/research/advanced-tool-use)  
3. Programmatic Tool Calling \| OpenAI API, [https\://developers.openai.com/api/docs/guides/tools-programmatic-tool-calling](https://developers.openai.com/api/docs/guides/tools-programmatic-tool-calling)  
4. Defeating Prompt Injections by Design \- arXiv, [https\://arxiv.org/html/2503.18813v1](https://arxiv.org/html/2503.18813v1)  
5. Fault-Tolerant Sandboxing for AI Coding Agents: A Transactional, [https\://arxiv.org/html/2512.12806v1](https://arxiv.org/html/2512.12806v1)  
6. DeltaBox: Millisecond-Scale Sandbox Checkpoint and Rollback for, [https\://arxiv.org/pdf/2605.22781](https://arxiv.org/pdf/2605.22781)  
7. Agents use I: How Claude Code Works \- CS2680 Modern AI Systems, [https\://cs2680.seas.harvard.edu/readings/sep-09](https://cs2680.seas.harvard.edu/readings/sep-09)  
8. What is an MCP server? A practical guide for 2026 \| ego(lite), [https\://lite.ego.app/article/what-is-an-mcp-server](https://lite.ego.app/article/what-is-an-mcp-server)  
9. OpenTelemetry GenAI Semantic Conventions: Tracing LLM Calls, [https\://safeguard.sh/resources/blog/opentelemetry-genai-semantic-conventions-explained-tracing-llm-calls-and-agents](https://safeguard.sh/resources/blog/opentelemetry-genai-semantic-conventions-explained-tracing-llm-calls-and-agents)  
10. Anthropic Claude API: A Developer Guide (2026) \- Khimananda Oli, [https\://khimananda.com/blog/anthropic-claude-api-a-developer-guide](https://khimananda.com/blog/anthropic-claude-api-a-developer-guide)  
11. Function calling \| OpenAI API, [https\://developers.openai.com/api/docs/guides/function-calling](https://developers.openai.com/api/docs/guides/function-calling)  
12. Code execution with MCP: building more efficient AI agents \\ Anthropic, [https\://www\.mbgsec.com/weblog/2025-11-08-code-execution-with-mcp-building-more-efficient-ai-agents-anthropic/](https://www.mbgsec.com/weblog/2025-11-08-code-execution-with-mcp-building-more-efficient-ai-agents-anthropic/)  
13. Benchmarking LLM Agents on Consequential Real World Tasks, [https\://arxiv.org/html/2412.14161v3](https://arxiv.org/html/2412.14161v3)  
14. Executable Code Actions Elicit Better LLM Agents \- arXiv, [https\://arxiv.org/html/2402.01030v4](https://arxiv.org/html/2402.01030v4)  
15. CodeAct: Executable Code Actions Elicit Better LLM Agents, [https\://www\.zhongzhuzhou.org/blog/2026-05-25-codeact-technical-review-en/](https://www.zhongzhuzhou.org/blog/2026-05-25-codeact-technical-review-en/)  
16. CodeAct: When LLMs Execute Code Instead of Text \- Medium, [https\://medium.com/@mingyang.heaven/codeact-when-llms-execute-code-instead-of-text-a-game-changing-approach-to-ai-agents-daea79f5a72c](https://medium.com/@mingyang.heaven/codeact-when-llms-execute-code-instead-of-text-a-game-changing-approach-to-ai-agents-daea79f5a72c)  
17. The Bitter Lesson of Tool Calling \- arXiv, [https\://arxiv.org/html/2608.06370v1](https://arxiv.org/html/2608.06370v1)  
18. Agent-Computer Interfaces Enable Automated Software Engineering, [https\://proceedings.neurips.cc/paper\_files/paper/2024/file/5a7c947568c1b1328ccc5230172e1e7c-Paper-Conference.pdf](https://proceedings.neurips.cc/paper_files/paper/2024/file/5a7c947568c1b1328ccc5230172e1e7c-Paper-Conference.pdf)  
19. Agent-Computer Interfaces Enable Automated Software Engineering, [https\://arxiv.org/html/2405.15793v3](https://arxiv.org/html/2405.15793v3)  
20. Programmatic tool calling on Claude: when it pays off \| Soba Labs, [https\://sobalabs.ai/blog/programmatic-tool-calling-claude/](https://sobalabs.ai/blog/programmatic-tool-calling-claude/)  
21. Programmatic tool calling: stop sending every tool result ... \- Blocks.ai, [https\://blocks.ai/blog/programmatic-tool-calling-claude-api](https://blocks.ai/blog/programmatic-tool-calling-claude-api)  
22. Code execution with MCP for efficient agents \- Anthropic, [https\://www\.anthropic.com/research/code-execution-with-mcp](https://www.anthropic.com/research/code-execution-with-mcp)  
23. Code execution cuts MCP token use \- hackers\&wizards, [https\://www\.hackersandwizards.dev/blog/2025/code-execution-mcp/](https://www.hackersandwizards.dev/blog/2025/code-execution-mcp/)  
24. 3.5 Advanced Features: Programmatic Tool Calling and Code, [https\://baohua.ai/books/claude\_guide/en/03\_tools/3.5\_programmatic.html](https://baohua.ai/books/claude_guide/en/03_tools/3.5_programmatic.html)  
25. Managed Agent APIs: What You Give Up in 2026 \- Crux Digits, [https\://cruxdigits.nl/blog/managed-agent-apis-2026/](https://cruxdigits.nl/blog/managed-agent-apis-2026/)  
26. Stop reasons and fallback \- Claude Platform Docs, [https\://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons)  
27. Claude API — AI Agent Skill by Anthropic \| AgenticSkills, [https\://agenticskills.io/skills/claude-api](https://agenticskills.io/skills/claude-api)  
28. Claude Opus 5.5 API Tutorial: Build an AI Incident Investigator, [https\://www\.datacamp.com/tutorial/opus-5-5-api-tutorial](https://www.datacamp.com/tutorial/opus-5-5-api-tutorial)  
29. Claude Code Architecture & Agent Loop, [https\://cc.bruniaux.com/guide/architecture/](https://cc.bruniaux.com/guide/architecture/)  
30. Anthropic Programmatic Tool Calling \- LiteLLM documentation, [https\://docs.litellm.ai/docs/providers/anthropic\_programmatic\_tool\_calling](https://docs.litellm.ai/docs/providers/anthropic_programmatic_tool_calling)  
31. Implementing programmatic tool calling on Amazon Bedrock \- AWS, [https\://aws.amazon.com/blogs/machine-learning/implementing-programmatic-tool-calling-on-amazon-bedrock/](https://aws.amazon.com/blogs/machine-learning/implementing-programmatic-tool-calling-on-amazon-bedrock/)  
32. OpenAI Assistants API Shutdown: The 2026 Migration Guide, [https\://clonepartner.com/blog/openai-assistants-api-shutdown-the-2026-migration-guide](https://clonepartner.com/blog/openai-assistants-api-shutdown-the-2026-migration-guide)  
33. Function calling with the Gemini API \- Google AI Studio, [https\://aistudio.google.com/docs/function-calling](https://aistudio.google.com/docs/function-calling)  
34. Code Mode: give agents an entire API in 1000 tokens, [https\://blog.cloudflare.com/code-mode-mcp/](https://blog.cloudflare.com/code-mode-mcp/)  
35. Cloudflare Code Mode for MCP: How to Give AI Agents Access to, [https\://medium.com/@danushidk507/cloudflare-code-mode-for-mcp-how-to-give-ai-agents-access-to-thousands-of-api-operations-without-111e8bedbd5c](https://medium.com/@danushidk507/cloudflare-code-mode-for-mcp-how-to-give-ai-agents-access-to-thousands-of-api-operations-without-111e8bedbd5c)  
36. Smolagents vs LangGraph: Which One's Easier to Build and Run AI, [https\://www\.zenml.io/blog/smolagents-vs-langgraph](https://www.zenml.io/blog/smolagents-vs-langgraph)  
37. Comprehensive Comparison of AI Agent Frameworks \- Medium, [https\://medium.com/@mohitcharan04/comprehensive-comparison-of-ai-agent-frameworks-bec7d25df8a6](https://medium.com/@mohitcharan04/comprehensive-comparison-of-ai-agent-frameworks-bec7d25df8a6)  
38. 11 Best Python AI Agent Frameworks (2026): LangGraph, CrewAI, [https\://www\.ayautomate.com/blog/best-python-ai-agent-frameworks](https://www.ayautomate.com/blog/best-python-ai-agent-frameworks)  
39. AI Agent Frameworks in 2026: The 17 Best Compared \- Diagrid, [https\://www\.diagrid.io/blog/ai-agent-frameworks](https://www.diagrid.io/blog/ai-agent-frameworks)  
40. 10 AI Agent Frameworks You Should Know in 2026 \- Medium, [https\://medium.com/@atnoforgenai/10-ai-agent-frameworks-you-should-know-in-2026-langgraph-crewai-autogen-more-2e0be4055556](https://medium.com/@atnoforgenai/10-ai-agent-frameworks-you-should-know-in-2026-langgraph-crewai-autogen-more-2e0be4055556)  
41. Comparing Open-Source AI Agent Frameworks \- Langfuse, [https\://langfuse.com/blog/2025-03-19-ai-agent-comparison](https://langfuse.com/blog/2025-03-19-ai-agent-comparison)  
42. 7 Python Frameworks for Orchestrating Local AI Agents \- KDnuggets, [https\://www\.kdnuggets.com/7-python-frameworks-for-orchestrating-local-ai-agents](https://www.kdnuggets.com/7-python-frameworks-for-orchestrating-local-ai-agents)  
43. OpenAI Agents SDK in Late 2026: What Is New in Python and, [https\://www\.developersdigest.tech/blog/openai-agents-sdk-whats-new-2026](https://www.developersdigest.tech/blog/openai-agents-sdk-whats-new-2026)  
44. Writing effective tools for AI agents \- Anthropic, [https\://www\.anthropic.com/research/writing-tools-for-agents](https://www.anthropic.com/research/writing-tools-for-agents)  
45. Anthropic Claude API: Developer Guide 2026 \- APIScout, [https\://apiscout.dev/guides/anthropic-claude-api-complete-developer-guide-2026](https://apiscout.dev/guides/anthropic-claude-api-complete-developer-guide-2026)  
46. Prompt Injection Risks: A Language Model Is Not a Security Boundary, [https\://andrewbaker.ninja/2026/10/10/prompt-injection-and-ai-agent-security-why-a-language-model-is-not-a-security-boundary/](https://andrewbaker.ninja/2026/10/10/prompt-injection-and-ai-agent-security-why-a-language-model-is-not-a-security-boundary/)  
47. Risk Management in the Age of AI Agents — OWASP Agentic Top, [https\://isvd.or.jp/en/guides/ai-agent-risk-management-owasp](https://isvd.or.jp/en/guides/ai-agent-risk-management-owasp)  
48. OWASP Top 10 for Agentic Applications 2026 \- Cycode, [https\://cycode.com/blog/owasp-top-10-agentic-applications/](https://cycode.com/blog/owasp-top-10-agentic-applications/)  
49. OWASP Top 10 for Agentic Applications: How to Test AI Agents, [https\://www\.rateai.ai/it/blog-post.php?slug=testing-ai-agents-the-owasp-top-10-for-agentic-applications-2026-explained](https://www.rateai.ai/it/blog-post.php?slug=testing-ai-agents-the-owasp-top-10-for-agentic-applications-2026-explained)  
50. OWASP Top 10 for Agentic Applications for 2026, [https\://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/)  
51. OWASP Top 10 for Agentic Applications: AI Agent Risks \- Equixly, [https\://equixly.com/glossary/owasp-top-10-agentic-applications/](https://equixly.com/glossary/owasp-top-10-agentic-applications/)  
52. OWASP Top 10 for Agents 2026 \- The LLM Evaluation Framework, [https\://deepeval.com/docs/frameworks-owasp-top-10-for-agentic-applications](https://deepeval.com/docs/frameworks-owasp-top-10-for-agentic-applications)  
53. OWASP Top 10 for Agentic Applications (2026), [https\://docs.modulos.ai/frameworks/owasp-top-10-agentic](https://docs.modulos.ai/frameworks/owasp-top-10-agentic)  
54. Which Platforms Provide Secure Isolation for AI Agent Workloads? 7, [https\://www\.qovery.com/blog/secure-isolation-ai-agent-workloads-platforms-compared](https://www.qovery.com/blog/secure-isolation-ai-agent-workloads-platforms-compared)  
55. AI Agent Sandboxes: Six Isolation Layers Compared \- Medium, [https\://medium.com/@r9644360/ai-agent-sandboxes-six-isolation-layers-compared-22f91e46e073](https://medium.com/@r9644360/ai-agent-sandboxes-six-isolation-layers-compared-22f91e46e073)  
56. Announcing the "AI Agent Standards Initiative" for Interoperable and, [https\://www\.nist.gov/news-events/news/2026/02/announcing-ai-agent-standards-initiative-interoperable-and-secure](https://www.nist.gov/news-events/news/2026/02/announcing-ai-agent-standards-initiative-interoperable-and-secure)  
57. SI Agent Standards Initiative \| NIST, [https\://www\.nist.gov/super-intelligence/si-agent-standards-initiative](https://www.nist.gov/super-intelligence/si-agent-standards-initiative)  
58. \[2503.18813\] Defeating Prompt Injections by Design \- arXiv, [https\://arxiv.org/abs/2503.18813](https://arxiv.org/abs/2503.18813)  
59. Defeating Prompt Injections by Design \- IEEE Computer Society, [https\://www\.computer.org/csdl/proceedings-article/satml/2026/785900a587/2jZks3ksGT6](https://www.computer.org/csdl/proceedings-article/satml/2026/785900a587/2jZks3ksGT6)  
60. (PDF) Defeating Prompt Injections by Design \- ResearchGate, [https\://www\.researchgate.net/publication/390176637\_Defeating\_Prompt\_Injections\_by\_Design](https://www.researchgate.net/publication/390176637_Defeating_Prompt_Injections_by_Design)  
61. CaMeL: Defeating Prompt Injections by Design \| Hacker News, [https\://news.ycombinator.com/item?id=43733683](https://news.ycombinator.com/item?id=43733683)  
62. Fault-Tolerant Sandboxing for AI Coding Agents \- arXiv, [https\://arxiv.org/pdf/2512.12806](https://arxiv.org/pdf/2512.12806)  
63. DeltaBox: Scaling Stateful AI Agents with Millisecond-Level ... \- arXiv, [https\://arxiv.org/html/2605.22781v2](https://arxiv.org/html/2605.22781v2)  
64. DeltaBox: Millisecond-Scale Sandbox Checkpoint and Rollback for, [https\://arxiv.org/html/2605.22781v3](https://arxiv.org/html/2605.22781v3)  
65. \[2512.12806\] Fault-Tolerant Sandboxing for AI Coding Agents \- arXiv, [https\://arxiv.org/abs/2512.12806](https://arxiv.org/abs/2512.12806)  
66. The Balkanization of Execution-Security Research for AI Coding, [https\://arxiv.org/html/2607.05743v1](https://arxiv.org/html/2607.05743v1)  
67. Pre-Execution Command Verification for Shell-Executing LLM Agents, [https\://arxiv.org/html/2607.21642v2](https://arxiv.org/html/2607.21642v2)  
68. Fault-Tolerant Sandboxing for AI Coding Agents: A Transactional, [https\://www\.researchgate.net/publication/398721633\_Fault-Tolerant\_Sandboxing\_for\_AI\_Coding\_Agents\_A\_Transactional\_Approach\_to\_Safe\_Autonomous\_Execution](https://www.researchgate.net/publication/398721633_Fault-Tolerant_Sandboxing_for_AI_Coding_Agents_A_Transactional_Approach_to_Safe_Autonomous_Execution)  
69. A Verification-vs.-Conformance Gap in Tool-Evolving Agents \- arXiv, [https\://arxiv.org/html/2604.00392v2](https://arxiv.org/html/2604.00392v2)  
70. Agentic Reasoning for Large Language Models Foundations ... \- arXiv, [https\://arxiv.org/html/2601.12538v2](https://arxiv.org/html/2601.12538v2)  
71. Beyond Static Tools: Test-Time Tool Evolution for Scientific Reasoning, [https\://arxiv.org/html/2601.07641v1](https://arxiv.org/html/2601.07641v1)  
72. DSLs for Natural Language Abstraction Interpretation and Execution, [https\://arxiv.org/html/2610.28311v1](https://arxiv.org/html/2610.28311v1)  
73. AI Agent Revolution: How Anthropic Cut Token Usage by 98% with, [https\://pub.towardsai.net/ai-agent-revolution-how-anthropic-cut-token-usage-by-98-with-code-execution-e276c9570bf0](https://pub.towardsai.net/ai-agent-revolution-how-anthropic-cut-token-usage-by-98-with-code-execution-e276c9570bf0)  
74. Inside the LLM Call: GenAI Observability with OpenTelemetry, [https\://opentelemetry.io/blog/2026/genai-observability/](https://opentelemetry.io/blog/2026/genai-observability/)  
75. OpenTelemetry GenAI Semantic Conventions: A Technical Guide, [https\://trussed.ai/resources/opentelemetry-genai-semantic-conventions-a-technical-guide](https://trussed.ai/resources/opentelemetry-genai-semantic-conventions-a-technical-guide)  
76. Tracing AI Agents: What OTel's GenAI Spans Actually Capture, [https\://pub.towardsai.net/tracing-ai-agents-what-otels-genai-spans-actually-capture-560fafc96de2](https://pub.towardsai.net/tracing-ai-agents-what-otels-genai-spans-actually-capture-560fafc96de2)  
77. Building an Agent Harness for OTel Instrumentation with GenAI, [https\://opentelemetry.io/blog/2026/agent-harness-genai-instrumentation/](https://opentelemetry.io/blog/2026/agent-harness-genai-instrumentation/)