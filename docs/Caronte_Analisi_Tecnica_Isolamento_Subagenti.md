# Caronte · Analisi tecnica dell’isolamento dei subagenti

| Voce | Valore |
|---|---|
| Identificativo | CAR-ISO-AD · versione 1.0 |
| Data e stato | 8 dicembre 2026 · analisi statica e suite di baseline, architettura proposta |
| Sorgente | `manuel-albanesee/Caronte`, `main`, `1b4d38263222f8190e751acb104e1924a20a5c78` |
| Documenti collegati | CAR-ISO-SRS · CAR-ISO-PLAN |

## 1. Baseline e metodo

Ho confrontato tutti i branch remoti visibili e letto il sorgente dal clone al commit fissato. I conteggi comprendono i commit raggiungibili dal tip. La distanza è calcolata sui commit esclusivi dei due riferimenti, equivalenti a `git rev-list --left-right --count origin/main...<ref>`.

| Branch | Tip | Totali | Avanti su main | Indietro da main |
|---|---|---:|---:|---:|
| `main` | `1b4d382` | 65 | 0 | 0 |
| `docs/coerenza-variabili-e-verifica-v2` | `f646bd4` | 64 | 0 | 1 |
| `docs/coerenza-variabili-e-verifica` | `f5c05cf` | 59 | 1 | 7 |
| `feat/routing-tetto-e-caronte-update` | `186c228` | 58 | 0 | 7 |

Il commit esclusivo `f5c05cf` modifica `README.it.md`, `TECHNICAL.md` e `VERIFICA.md`. `main` contiene i cambi applicativi più avanzati ed è la base tecnica scelta. La suite `node --test tests/*.test.cjs`, eseguita sul clone con Node 24.22.3 e Linux x86_64, ha prodotto **165 test, 164 superati, 0 falliti, 1 saltato**. Il caso saltato riguarda i percorsi Windows 8.3. Questa è la prova di regressione della baseline. MXC, Sandlock e Windows Sandbox non sono stati eseguiti durante l’analisi. [Commit analizzato](https://github.com/manuel-albanesee/Caronte/commit/1b4d38263222f8190e751acb104e1924a20a5c78) · [Commit solo documentale](https://github.com/manuel-albanesee/Caronte/commit/f5c05cf6b5390519efe2c396713812d180bfc029)

## 2. Architettura attuale e punti di intervento

| Area | Riscontro nel codice | Cambiamento previsto |
|---|---|---|
| CLI e avvio | `start()` legge i settings locali, aggiorna dipendenze, compone `env` a partire da `process.env` e avvia Headroom con `wrap claude`. La matrice CI è Ubuntu/Windows con Node 22 e 24. | Tenere lancio e aggiornamenti nel coordinatore host. Aggiungere comando isolato esplicito, costruzione di un ambiente minimo e preflight effettivo prima di avviare un worker. [CLI](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/caronte.cjs#L14-L70) · [CI](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.github/workflows/tests.yml#L5-L24) |
| Delega | `validate()` intercetta `Agent/Task`, valida brief, routing, FSR e gate ICM. Invoca `authorize()` per la scrittura. Il ramo di convivenza ECC ammette casi ECC nativi fuori dal brief del kit. `SubagentStart` fornisce contesto. | Riutilizzare le validazioni semantiche separandole dal trasporto nativo. Il coordinatore emette un incarico verificato e lo avvia attraverso il backend. In modalità isolata si verifica che anche i flussi ECC nativi e i richiami diretti non producano esecuzioni fuori dal percorso autorizzato. [Validatore](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/hooks/validate-agent-brief.cjs#L101-L142) · [Hook](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/settings.routing.example.json#L10-L52) |
| Profili e shell | L’implementatore Sonnet dispone di `Read/Edit/Write`, Bash e PowerShell. Il profilo ECC reviewer dispone di `Read/Grep/Glob` e consegna testo. `enforce-worker` è collegato a comandi e scritture specifici. GateGuard valuta Bash e RTK riscrive comandi Bash/PowerShell. | Definire strumenti effettivi per processo e ruolo. L’eventuale riscrittura RTK resta nel percorso confinato. Gli strumenti di file e ricerca devono ricevere lo stesso perimetro di sicurezza della shell. Il report strutturato del reviewer viene salvato nell’area di consegna assegnata. [Implementatore](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/agents/implementazione-sonnet.md) · [Revisore](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/agents/ecc-code-reviewer.md) · [GateGuard/RTK](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/hooks/gateguard-rtk.cjs#L11-L48) |
| Consegna | `delivery.cjs` usa un indice Git temporaneo, archivia lo stato sotto il git-dir, salva un `active.json` per git-dir e costruisce diff e ricevute sulla root corrente. `check()` esegue test con `spawnSync` e copia `process.env`. | Riutilizzare policy sui percorsi, piani, selettori e parsing dei risultati. Nel percorso isolato, sostituire lo spawn diretto con il runner confinato e mantenere piani e ricevute in area host. `runId` e `attemptId` sostituiscono il presupposto di un solo incarico attivo per git-dir per questa modalità. [Stato](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/routing/delivery.cjs#L28-L57) · [Test](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/routing/delivery.cjs#L220-L271) |
| ICM | `check()` legge `verify.command`/`args`, fa `spawnSync` nella root e firma logicamente la ricevuta con hash degli input/output. `TaskCompleted` dipende dalla ricevuta di fase. | Rendere sostituibile l’esecutore. Nel ramo isolato i test e i verificatori ICM eseguono sul candidato immutabile tramite copia di verifica e policy dedicata. L’host valida gli output dichiarati e scrive lo stato ICM dopo aver ricontrollato la corrispondenza. [Verificatore](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/routing/icm.cjs#L116-L157) · [Task ICM](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/hooks/icm-task.cjs#L16-L31) |
| Installazione e stato | `install.cjs` installa asset gestiti sotto `.claude/`, integra i settings locali e conserva hook estranei. `auto-update.cjs` usa revisione di installazione e lock. `telemetry.cjs` ricava dati da hook/transcript. | Tenere eseguibili fidati e configurazione del backend fuori dalle copie del worker. Applicare migrazioni esplicite e reversibili. Mappare gli eventi isolati a dati operativi minimizzati, preservando il toggle della telemetria. [Installer](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/install.cjs#L98-L190) · [Aggiornamento](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/auto-update.cjs#L69-L150) |
| Coordinatore e UI | `coordinator-stop.cjs` controlla la baseline del worktree a fine turno. Il pannello segue eventi nativi di delega e strumenti. | Aggiornare in modo esplicito la baseline del coordinatore solo dopo un apply autorizzato. In prima iterazione CLI e report sono le fonti operative. La UI dovrà consumare eventi isolati espliciti prima di mostrare stato o progressi del run. [Coordinatore](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/hooks/coordinator-stop.cjs) · [Pannello](https://github.com/manuel-albanesee/Caronte/blob/1b4d38263222f8190e751acb104e1924a20a5c78/.claude/skills/caronte-panel/hooks/register.js) |

Il rischio tecnico prioritario è raggiungere il confine OS con **tutte** le operazioni. Anthropic documenta che il proprio sandbox della shell copre i comandi e i processi figli. Gli strumenti nativi di file, gli hook e i server MCP locali seguono altre regole. Inoltre, nella baseline Caronte, selettori di test e gate ICM stabiliscono cosa eseguire, ma usano ancora processi lanciati dalla root corrente. [Sandbox Claude Code](https://code.claude.com/docs/en/sandboxing)

## 3. Descrizione dell’architettura proposta

Il documento segue ISO/IEC/IEEE 42010:2022 per collegare stakeholder, concern, viste, corrispondenze e motivazioni. La vista logica tratta responsabilità, quella di deployment tratta processi e domini di fiducia e quella informativa lega artefatti e ricevute. La descrizione è una proposta adattata a Caronte. [ISO/IEC/IEEE 42010:2022](https://www.iso.org/standard/74393.html)

| Stakeholder e interesse | Vista | Evidenza necessaria |
|---|---|---|
| Sviluppatore · protezione di PC e lavoro locale | Deployment e consegna | Prove rilevanti per OS e prova di apply con staging presente |
| Maintainer · compatibilità e manutenzione | Logica e decisioni | Moduli riusati, dipendenze opzionali, matrice CI |
| Revisore tecnico · completezza della catena di fiducia | Deployment e dati | Tool inventariati, policy effettiva, digest e ricevute |
| Operatore · diagnosi e recupero | Dati e ciclo di vita | Esiti, audit, timeout, ripresa e pulizia |

### 3.1 Vista logica e confini di fiducia

~~~mermaid
flowchart TD
    U["Sviluppatore e repository"] --> C["Caronte host"]
    C --> M["Fornitore del modello"]
    C --> I["Implementatore confinato"]
    I --> K["Candidato congelato"]
    K --> V["Verificatore confinato"]
    K --> R["Revisore confinato"]
    V --> C
    R --> C
    C --> A["Applicazione autorizzata"]
~~~

- **Host fidato.** Caronte seleziona un backend attestato dal preflight, prepara la policy, custodisce autenticazione e ricevute, deriva la patch e governa l’applicazione. Le funzionalità di aggiornamento dipendenze e sincronizzazione restano operazioni esplicite sul lato host.
- **Processi di ruolo.** L’implementatore ha una copia di lavoro privata, il revisore monta input in sola lettura e può scrivere nel proprio output, il verificatore lavora su una copia derivata dal candidato congelato, con area separata per gli output dichiarati. Le scritture approvate del verificatore non diventano modifiche del candidato.
- **Strumenti.** Operazioni tipizzate di lettura, ricerca, modifica e test vengono instradate al processo confinato. Una shell, se inclusa nel profilo e abilitata dal pilota, esegue solo nel backend con processo figlio tracciato. Il processo di orchestrazione non deve eseguire l’azione al posto del worker nel caso di errore.
- **Modello.** Per il primo test end-to-end usare un risponditore locale pilotato e un client host fidato. Per il pilota reale, il client host controlla le chiamate modello e inoltra solo richieste di tool dichiarate. Un percorso possibile è l’Agent SDK con tool nativi disabilitati e provider MCP esplicito che delega al runner. Il client protocollo host usa un ambiente di configurazione fidato, senza hook, plugin o MCP caricati dal repository. La compatibilità con il metodo di autenticazione reale e con Headroom va dimostrata nella prova di integrazione. Il percorso isolato resta bloccato se dipende dal trasferimento delle credenziali al worker. [Agent SDK TypeScript](https://code.claude.com/docs/en/agent-sdk/typescript)

La prova nativa con `Read/Edit/Write` è distinta dalla prova del percorso mediato: se il pilota offre gli strumenti nativi, questi devono essere collaudati sotto il boundary. Se offre solo strumenti mediati, il test verifica l’assenza degli strumenti nativi e l’effettivo confinamento delle operazioni equivalenti.

### 3.2 Vista di deployment

| Piattaforma | Backend | Condizione di capacità |
|---|---|---|
| Linux | Sandlock con Landlock e seccomp. Binario fidato, build/versione fissata, postura stretta. | Probe di kernel e capacità effettive. Verificare deny di filesystem e rete, figli e descrittori ereditati. La documentazione indica Linux 6.12+ per la postura stretta completa. [Sandlock](https://sandlock.io/docs/getting-started.html) |
| Windows nativo | MXC `ProcessContainer`. Prima prova con strumenti firmati Microsoft e versione fissata. Se la linea Node preesistente è 22, valutare un helper .NET 8 separato prima di aggiungere l’SDK TypeScript al runtime principale. | Windows 11 24H2+, probe della policy e identificazione del tier effettivo. Accettare solo configurazioni collaudate. `SystemRoot` esplicito e `LOCALAPPDATA/TEMP/TMP` in area privata. Preparazione host eventualmente demandata all’amministratore. [Quickstart MXC](https://learn.microsoft.com/en-us/windows/apps/develop/mxc/quickstart) · [Supporto backend](https://learn.microsoft.com/en-us/windows/apps/develop/mxc/platform-support) |
| Windows, codice sconosciuto | Windows Sandbox per verifica assistita. Input ripulito in sola lettura, rete e appunti disattivati. Copia di lavoro scrivibile interna alla VM, senza mount host scrivibili nel pilota. | Verificare edizione, virtualizzazione, provisioning offline e istruzioni di rientro dell’esito. Nessuna attestazione automatica da un esito trasferito manualmente. [Configurazione Windows Sandbox](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file) |

La preparazione dei ruoli deve usare env in allowlist, percorsi assoluti di runtime, directory temporanee private e solo pipe o handle richiesti. Il worker non riceve il profilo utente, socket del motore container, cache di autenticazione o accesso al git-dir. I test possono richiedere runtime o cache preallestiti e limitati; la scelta è parte della policy approvata. Il deny di rete va attestato anche per i processi figli e per i servizi locali esclusi.

### 3.3 Vista informativa e interfacce

| Oggetto o operazione | Contratto proposto |
|---|---|
| `probe(policy)` | Ritorna backend, versione, tier, capacità effettive, motivi e verdetto. Un warning che incide su una capacità richiesta blocca l’avvio. |
| `run(spec)` e `cancel(runId, attemptId)` | Spec versionata con ruolo, root, profilo, argv o operazione tipizzata, ambiente esplicito, policy, budget e timeout. Esito con codice, motivo, durata e riferimenti a output limitati. Cancel termina e attende l’albero dei processi. |
| Manifesto host | `schemaVersion`, `runId`, `attemptId`, base commit/tree, perimetro read/write, profilo e policy digest. Registra versione di backend e toolchain e riferimento ICM se presente. |
| Candidato e patch | Copia congelata, digest SHA-256 dei byte dei file e del manifesto canonico, tenendo conto di percorso e tipo. La patch è derivata dall’host con file regolari ammessi, limiti su dimensione e quantità e digest dei byte effettivi. |
| Verifica e report | Ricevuta host legata a `runId/attemptId`, candidato, patch, policy, test e toolchain. Il report prodotto dal revisore è trattato come input, validato a schema e raccolto dall’host dal canale del suo incarico. |
| Documentazione e audit | Metadati strutturati di fase, errori tipizzati ed esiti. Workdir e output privati con una scadenza esplicita. Nessun contenuto di progetto nella telemetria. |

**Percorsi e Git.** Esportare dal commit scelto con tooling host controllato, verificando l’inventario e copiando solo blob regolari nelle copie. Nel pilota bloccare symlink, junction/reparse point, alias ambigui e collisioni case-insensitive, hard link nei percorsi esaminati, submodule e tipi speciali finché non esiste un contratto verificato. Conservare byte e permessi eseguibili supportati. Evitare di importare `.git` o aprire il git-dir comune al worker. L’allowlist di modifica si verifica nella propria interfaccia e dopo il congelamento anche quando il backend permette scritture più ampie nella sola area eliminabile. Il repository originale resta fuori dallo spazio scrivibile. [Git worktree](https://git-scm.com/docs/git-worktree)

**Applicazione e ripresa.** Il coordinatore identifica la repo tramite root canonica, serializza i propri apply per repo, verifica HEAD, fingerprint dei soli percorsi coinvolti e digest di patch e attestazioni. Esegue un controllo di applicabilità con Git in un ambiente host controllato, poi l’applicazione senza aggiornare lo staging. Usa un journal con stato antecedente e risultato per diagnosticare un arresto. In caso di modifica concorrente, il recupero confronta i contenuti correnti e richiede risoluzione esplicita quando l’origine del cambiamento è ambigua. Evitare rollback distruttivi. Una contestuale modifica esterna resta possibile, quindi l’operatore deve poter distinguere un conflitto da un’applicazione completata.

## 4. Decisioni e limiti del modello di minaccia

| Decisione | Motivo e trade-off |
|---|---|
| AD-01 · Copie esportate da commit | Mantiene il git-dir fuori dall’area del worker. Caronte assume la ricostruzione di patch e gestione degli input. |
| AD-02 · Isolamento dei carichi di lavoro e tool mediati | Copre shell, file, test e figli preservando le credenziali sul lato host. L’integrazione Claude e l’eventuale parità con Headroom richiedono un collaudo dedicato. |
| AD-03 · MXC su Windows, Sandlock su Linux | Usa backend adatti ai rispettivi toolchain. La promozione avviene per versione, OS e policy effettivamente collaudati. |
| AD-04 · Windows Sandbox separato | Consente una verifica assistita più separata dall’host. Il pilota rinuncia alla restituzione automatica verificabile quando manca un canale ristretto. |
| AD-05 · Flag esplicito e blocco all’errore | Permette di valutare l’adozione senza modificare il percorso normale. La modalità protetta deve bloccare sia all’avvio sia su errore successivo di capacità. |

Il modello di minaccia assume host, amministratore e distribuzione dei launcher fidati. Considera input e comandi di progetto o del modello non fidati, figli, percorsi indiretti, conflitti, output alterati e accesso accidentale a credenziali. Il pilota non difende da root/amministratore ostile, compromissione del kernel/hypervisor o segreti deliberatamente inclusi nel sorgente assegnato. I risultati positivi attestano la configurazione provata su quell’host e vanno ripetuti sulle piattaforme dichiarate.
