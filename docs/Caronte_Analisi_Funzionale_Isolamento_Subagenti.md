# Caronte · Analisi funzionale dell’isolamento dei subagenti

| Voce | Valore |
|---|---|
| Identificativo | CAR-ISO-SRS · versione 1.0 |
| Data e stato | 8 dicembre 2026 · proposta generata da conversazione e codice, in attesa di validazione del maintainer |
| Baseline | Caronte 2.4.0, `main`, `1b4d38263222f8190e751acb104e1924a20a5c78` |
| Documenti collegati | CAR-ISO-AD, analisi tecnica · CAR-ISO-PLAN, piano di implementazione |

## 1. Scopo e perimetro

Caronte deve confinare il lavoro di implementazione e revisione svolto tramite Claude Code. L’implementatore può intervenire sui file autorizzati di una copia di lavoro e consegna una patch. Il revisore può consultare sorgenti e patch in sola lettura e consegna un report. Caronte governa i permessi, conserva le credenziali del modello nel proprio perimetro e applica una patch solo dopo la revisione e le verifiche previste.

Il primo rilascio riguarda progetti Git locali, avvio esplicito, un implementatore e un revisore per incarico, test applicativi mirati e toolchain già provisionata. Il pilota usa una revisione committata esplicita, oppure HEAD in assenza di una revisione indicata. Una sessione isolata non importa automaticamente lo staging, le modifiche locali o i file ignorati. Dipendenze o script di provenienza sconosciuta seguono un percorso di verifica separato, con Windows Sandbox su host idonei. L’integrazione generalizzata di plugin, il recupero di dipendenze in rete durante il run e l’applicazione automatica su branch remoti restano fuori dal primo rilascio.

L’impostazione segue ISO/IEC/IEEE 29148:2018 per contesto, interfacce, requisiti verificabili, criteri di verifica e tracciabilità. La specifica è una proposta di progetto. Le priorità e le assunzioni esplicite richiedono validazione del maintainer. [ISO/IEC/IEEE 29148:2018](https://www.iso.org/standard/72089.html)

Nota di aggiornamento (15 dicembre 2026, fase 26): il modello d'uso verificato e il seguente. Il worker Claude resta sull'host; i comandi (o una copia del progetto) girano nella sandbox; Caronte valuta l'esito; il revert e scartare la sandbox o la copia. In modalita isolata un hook PreToolUse applica default-deny ai subagent (Bash/PowerShell senza piano scrivibile, scritture MCP, web, percorsi di segreti) e la copia del progetto esclude i segreti. Le affermazioni di questo documento che presuppongono worker Claude confinati dentro il backend (sezioni 1, 3 UC-02, RNF-01, RNF-03) restano come cronologia ma sono superate da questo modello. Sul punto RNF-03: la rete e negata di default; una fase `install` opt-in con rete limitata (`--net-allow`, solo Sandlock, `--ignore-scripts`) e stata aggiunta e misurata in WSL; su Windows Sandbox la rete e tutto-o-niente e la fase install non e disponibile. L'isolamento resta opt-in, mai di default. Esiti e lacune: dossier di accettazione.

## 2. Attori e obiettivi

| Attore | Responsabilità | Risultato atteso |
|---|---|---|
| Sviluppatore | Seleziona repo, incarico e modalità isolata. Autorizza l’applicazione nel pilota. | Ottiene diff, risultati e motivi di eventuale blocco. Conserva il proprio lavoro locale. |
| Coordinatore Caronte | Valida incarico, policy e backend. Prepara copie, governa l’esecuzione, verifica gli output e gestisce l’applicazione. | Le azioni autorizzate sono legate a un run e a una baseline riproducibili. |
| Implementatore | Legge input, modifica esclusivamente la copia assegnata e attiva le verifiche approvate. | Consegna un candidato riproducibile con esiti dei criteri. |
| Revisore | Legge la baseline e il candidato congelato, oppure la patch equivalente. Restituisce rilievi ed esito per criterio. | Il report riguarda esattamente il candidato identificato dal coordinatore. |
| Verificatore | Esegue test mirati e verificatori ICM dentro il confinamento, con policy propria. | Il coordinatore emette una ricevuta associata al contenuto effettivamente verificato. |

| Obiettivo | Esito osservabile |
|---|---|
| O1 · Minimo privilegio | Shell, strumenti file, test e processi figli rispettano la stessa decisione di confinamento per ruolo. |
| O2 · Controllo della consegna | Ogni patch ricevuta è associata alla base, al perimetro autorizzato, a verifiche e a una revisione. |
| O3 · Adozione graduale | La modalità isolata si attiva esplicitamente e fornisce diagnosi utilizzabili su Linux e Windows. |

## 3. Casi d’uso

| Caso | Flusso nominale | Alternative e postcondizioni |
|---|---|---|
| UC-01 · Avvio | Lo sviluppatore seleziona il progetto e l’incarico. Caronte verifica backend e policy, mostra i limiti e produce il manifesto con base e file autorizzati. | Backend assente, configurazione invalida o prerequisito mancante producono `BLOCCATO` prima dell’avvio. Il repository originale rimane intatto. |
| UC-02 · Implementazione | Il worker parte in un processo dedicato. Legge il sorgente assegnato e modifica i file consentiti, comprese aggiunte o cancellazioni espressamente previste. Consegna esiti e copia candidata. | Errore di permesso, annullamento, timeout o output invalido rendono il tentativo inapplicabile. Un nuovo tentativo ottiene uno spazio e un identificativo propri. |
| UC-03 · Verifica e revisione | Caronte congela il contenuto, deriva la patch ed esegue le verifiche dichiarate su una copia derivata dal medesimo candidato. Il revisore legge il candidato e restituisce un report per lo stesso digest. | Un test mancante, fallito o obsoleto o una review con esito diverso da `APPROVATO` blocca l’applicazione. Una rettifica del candidato richiede nuova verifica e nuova revisione. |
| UC-04 · Applicazione | Lo sviluppatore consulta il risultato e autorizza l’applicazione. Caronte ricontrolla base, contenuti interessati e staging, poi applica al worktree. | Divergenza nei percorsi interessati, cambio di HEAD durante la finestra di verifica, conflitto o errore interrompono l’operazione. Le modifiche locali estranee restano disponibili. |
| UC-05 · Interruzione e ripresa | Lo sviluppatore interrompe il run o riapre Caronte dopo un arresto. Caronte mostra lo stato e, se possibile, riparte dall’ultimo artefatto immutabile valido. | Una run incompleta resta inapplicabile. Un artefatto senza ricevuta valida richiede la fase corrispondente. |
| UC-06 · Esecuzione di materiale sconosciuto | Lo sviluppatore seleziona la verifica in Windows Sandbox, con input ripulito e in sola lettura, rete e appunti disattivati. | Se la capacità richiesta manca o l’esito verificabile non rientra dal canale approvato, lo stato è `NON VERIFICATO`. La verifica VM del pilota è assistita. |

## 4. Requisiti verificabili

Obbl. indica una condizione di rilascio per il perimetro indicato nel piano. Pilota indica una funzione subordinata al collaudo del backend specifico.

| ID | Priorità | Requisito | Criterio di accettazione |
|---|---|---|---|
| RF-01 | Obbl. | Caronte deve attivare l’isolamento su scelta esplicita e riportare backend, ruolo e capacità effettive prima dell’esecuzione. | Un run con backend mancante termina prima del primo comando. L’avvio esistente conserva il proprio comportamento quando la modalità isolata è disattivata. |
| RF-02 | Obbl. | Caronte deve preparare copie private distinte e un manifesto di run con base, profilo, file autorizzati e verifiche. | Da una repo con staging e file ignorati il manifesto identifica la revisione scelta. Le copie escludono lo staging, i file ignorati e i metadati Git condivisi. |
| RF-03 | Obbl. | Il revisore deve leggere il candidato e la patch con accesso in sola lettura e consegnare un report nella propria area di output. | Il revisore legge un sorgente noto e consegna un report valido. Ogni tentativo di scrittura su quel sorgente o negli output dell’implementatore è negato. |
| RF-04 | Obbl. | L’implementatore deve produrre le modifiche previste entro i file autorizzati e restituire gli esiti per criterio. | Un incarico che prevede modifica, aggiunta e cancellazione produce il diff previsto. Un cambiamento estraneo non può entrare nella patch accettata. |
| RF-05 | Obbl. | I test mirati e i verificatori ICM devono essere eseguiti sotto confinamento sul candidato congelato, con ricevute prodotte da Caronte. | I test vedono il candidato corretto. Risultato assente, zero test quando previsti o digest diverso non producono una ricevuta valida. |
| RF-06 | Obbl. | Il report deve identificare la patch, indicare un esito complessivo e associare evidenze agli ID dei criteri. | Per lo stesso candidato sono distinguibili `APPROVATO`, `DA_CORREGGERE` e `NON_VERIFICATO`. Un report parziale o riferito a un’altra patch non consente l’applicazione. |
| RF-07 | Obbl. | Caronte deve applicare esclusivamente il candidato verificato e revisionato dopo conferma esplicita nel pilota. | Un cambio sulla base, sui file interessati o sulla patch fa fallire il controllo. Conferma ripetuta dello stesso run non applica due volte. |
| RF-08 | Obbl. | Caronte deve gestire annullamento, timeout e riapertura, con uno stato osservabile per ogni tentativo. | Un run cancellato non lascia processi figli attivi e non è applicabile. Una ripresa riusa soltanto artefatti con attestazioni ancora valide. |
| RF-09 | Pilota | Caronte deve offrire un flusso di verifica assistita per script o dipendenze sconosciuti con Windows Sandbox su host idonei. | La prova controlla input in sola lettura, rete e appunti disattivati e restituzione limitata dell’esito. Se l’host non è idoneo, la verifica resta bloccata. |

| ID | Qualità e requisito | Criterio di accettazione |
|---|---|---|
| RNF-01 | Riservatezza · Il worker e i suoi figli ricevono variabili e handle strettamente necessari e accesso ai soli percorsi previsti. | Segreto fittizio fuori perimetro e variabile fittizia del genitore sono inaccessibili per entrambi i ruoli. Test distinti per shell, strumenti file e processi figli. |
| RNF-02 | Integrità · I permessi OS proteggono il repository originale, lo stato Caronte e le ricevute. Le regole sui file autorizzati sono validate anche in ingresso e in consegna. | Modifiche al repository originale, agli artefatti immutabili o all’area di un altro ruolo falliscono. Un’alterazione del candidato invalida le attestazioni. |
| RNF-03 | Controllo rete · I carichi di lavoro e i loro figli non accedono alla rete nel pilota. Le richieste al modello, quando abilitate, partono dalla componente host fidata con operazioni delimitate. | Una fixture di rete distingue un divieto da un servizio spento. Nessuna credenziale del fornitore compare nell’ambiente, nelle copie o nei log del worker. |
| RNF-04 | Compatibilità · Caronte mantiene la compatibilità documentata Node 22+ per il percorso esistente. La disponibilità del backend isolato è verificata separatamente. | Passano la matrice di regressione Windows/Linux e i test di upgrade, reinstallazione e opt-out di telemetria già supportati. |
| RNF-05 | Audit e privacy · Il run registra ID, ruoli, backend, esiti, tempi e digest. L’evidenza operativa è distinta dalla telemetria facoltativa. | Il report diagnostico e la telemetria non contengono prompt, credenziali o contenuto dei file. Gli artefatti di lavoro necessari sono privati e hanno un ciclo di vita dichiarato. |
| RNF-06 | Affidabilità · I ruoli devono avere un termine massimo, quote e pulizia dei processi per backend. | Il processo e i discendenti terminano al superamento della soglia. Crash simulato e retry lasciano artefatti non approvati inapplicabili. |
| RNF-07 | Usabilità · I blocchi indicano ruolo, fase, categoria della causa e azione successiva. | Le prove distinguono almeno backend mancante, policy incompatibile, verifica fallita, review incompleta e conflitto locale. |

ISO/IEC 25010:2023 guida la scelta degli attributi di qualità e dei relativi criteri di accettazione. [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html)

## 5. Regole di prodotto e assunzioni

- **Regola di applicazione.** La revisione approva un digest di patch e candidato. Base, perimetro, verifiche e review devono riferirsi allo stesso tentativo. Un cambiamento invalida l’approvazione interessata.
- **Regola di compatibilità.** La modalità isolata blocca una delega richiesta se non può fornire le capacità dichiarate. Il percorso normale resta disponibile attraverso un nuovo avvio esplicito con la modalità normale.
- **Regola sui dati.** La copia parte da file committati selezionati. Un segreto già committato è un rischio di preparazione del contenuto. Vanno esclusi i percorsi sensibili noti e i file indispensabili devono essere dichiarati.
- **Assunzione A1.** La procedura può usare fixture e toolchain preinstallate nel pilota. Le policy che richiedono accesso a cache o risorse aziendali saranno valutate separatamente.
- **Assunzione A2.** Il proprietario del PC o un amministratore controlla l’installazione fidata, i backend e l’eventuale abilitazione della VM.
- **Assunzione A3.** La conferma dell’utente prima dell’applicazione è una scelta proposta per il primo rollout. Una futura automazione dell’applicazione richiederà regole proprie.

## 6. Validazione della specifica

Il maintainer verifica i sei casi d’uso con il repository sintetico e un progetto fidato rappresentativo. La matrice dei casi di prova è in CAR-ISO-PLAN. I requisiti RNF-01, RNF-02 e RNF-03 richiedono prove effettive su ciascun backend dichiarato supportato, oltre alle prove di integrazione del toolchain. Il funzionamento dei ruoli e il vincolo imposto dal sistema operativo devono risultare verificabili separatamente.
