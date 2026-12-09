# Caronte · Piano di implementazione dell’isolamento dei subagenti

| Voce | Valore |
|---|---|
| Identificativo | CAR-ISO-PLAN · versione 1.0 |
| Data e stato | 8 dicembre 2026 · pronto per la pianificazione |
| Base iniziale | `main` · `1b4d38263222f8190e751acb104e1924a20a5c78` |
| Documenti collegati | CAR-ISO-SRS · requisiti e casi d’uso. CAR-ISO-AD · sorgente analizzato, architettura e decisioni. |
| Responsabile proposto | Maintainer Caronte per perimetro, accettazione e promozione. Sviluppo, revisione e collaudo sono responsabilità distinte. |

## 1. Risultato e strategia di consegna

Rilasciare una modalità di delega isolata, opt-in. Su Linux usa Sandlock. Su Windows nativo usa MXC solo nelle configurazioni dimostrate. L’implementatore opera in una copia privata, il revisore riceve input in sola lettura e Caronte conserva il controllo sull’applicazione della patch. Il primo ciclo significativo è **implementazione → congelamento → test sotto confinamento → review → apply autorizzato**.

Il piano riprende da ISO/IEC/IEEE 16326:2019 la pianificazione di attività, responsabilità, risorse, controllo e rischi, e da ISO/IEC/IEEE 29119‑2:2021 l’impostazione di pianificazione, esecuzione, monitoraggio e chiusura delle prove. L’adozione delle norme è documentale e proporzionata al progetto. [ISO/IEC/IEEE 16326:2019](https://www.iso.org/standard/75276.html) · [ISO/IEC/IEEE 29119-2:2021](https://www.iso.org/standard/79428.html)

| Traguardo | Contenuto | Criterio di passaggio |
|---|---|---|
| M1 · Fattibilità | Probe Windows/Linux, fixture a due ruoli, figlio Node, prova di integrazione Claude con risposte pilotate. | Evidenze OS e percorso tool documentati separatamente. La fattibilità resta specifica per piattaforma. |
| M2 · Pilota tecnico | Consegna a due ruoli, runner test/ICM confinato, report e ricevute, apply esplicito, prova di errore/ripresa. | Tutti i test bloccanti del backend interessato passano. Il percorso normale supera la regressione. |
| M3 · Rilascio opt-in | Collaudo su progetto rappresentativo, procedura di rollback, guida e matrice supportata. Verifica assistita Windows Sandbox su macchina idonea. | Il maintainer approva i log di prova, i prerequisiti pubblicati e le limitazioni. La modalità protetta resta indisponibile sulle configurazioni senza evidenza. |

## 2. Attività e ordine di implementazione

I nomi di nuovi moduli e comandi sono proposte da stabilizzare nella prima PR. Le stime sono giornate-persona di implementazione e verifica. Non includono attese per disponibilità macchina, approvazione dell’amministratore o revisione esterna.

| ID | Dipende da | Attività e deliverable | Uscita verificabile | Stima |
|---|---|---|---|---:|
| P0 | — | Fissare la baseline, inventariare tool, runner, hook ed eccezioni ECC. Aggiungere fixture Git con due file autorizzati, un file esterno fittizio, una variabile fittizia e un processo figlio. Definire manifesti di prova e traccia dei prerequisiti. | Conteggio suite e SHA ripetibili. La fixture conferma che il controllo non confinato può vedere i dati sintetici e che la prova confinata misura una differenza. | 1–2 |
| P1 | P0 | Verificare Sandlock e MXC su host rappresentativi. Su Windows acquisire versione del sistema operativo, esito di `wxc-exec.exe --probe`, tier e risultato della policy. Provare PowerShell e Node figlio. Su Linux registrare kernel, versione Sandlock e postura effettiva. | Prove V01–V05 riuscite per ciascun backend candidato. Registrare separatamente limitazioni e disponibilità. Un backend assente blocca il proprio pilota. | 1–3 |
| P2 | P0 | Introdurre manifesti versionati, esportazione dal commit, sorgenti e output separati per ruolo, gestione percorsi e verifica post-run. Isolare i commit e lo staging dell’utente. Aggiungere stato privato per run e tentativo. | Fixture V06–V07. Due run distinti possono prepararsi senza condividere stato. Nessun git-dir condiviso o credenziale entra nelle copie. | 2–3 |
| P3 | P1, P2 | Implementare il launcher cross-platform e adapter Linux/Windows con `probe/run/cancel`, env minimo, quote, timeout e stop dell’albero. Portare nel backend le operazioni tipizzate dei tool e i processi figli. | V01–V08 diventano test ripetibili. Backend incompatibile, errore di spawn o fallback degradato restituiscono `BLOCCATO` prima di ogni avvio alternativo. | 3–5 |
| P4 | P3 | Collegare Claude Code. Riutilizzare brief, routing, ICM gate e FSR sul lato host. Introdurre comando pilota come `caronte isolate run <spec.json>`, con tool consentiti espliciti. Collaudare Bash/PowerShell e `Read/Edit/Write` nei percorsi esposti. | V09–V10. Con endpoint pilotato gli eventi dimostrano l’instradamento reale. Su canale reale provare autenticazione host, disponibili tool e stop su tipo di tool inatteso. | 3–5 |
| P5 | P3, P4 | Collegare `delivery.cjs` e `icm.cjs` mediante runner iniettabile. Congelare il candidato, derivare patch, acquisire evidenza indipendente di test e review, verificare digest e apply senza toccare lo staging. Aggiungere journal e lock per repository. | V11–V15. Il flusso positivo e gli errori di test, review e apply sono ripetibili. I test eseguono nella copia confinata e la ricevuta viene scritta dal coordinatore. | 3–5 |
| P6 | P1, P2 | Preparare percorso assistito Windows Sandbox con input ripulito in sola lettura, lavoro nella VM e rete/appunti disattivati. Documentare provisioning, raccolta manuale dell’esito e comportamento in assenza del canale di restituzione. | V16 su host idoneo. La modalità VM è documentata con lo stato effettivo della verifica e le prove del profilo. | 1–2 |
| P7 | P4, P5, P6 per la guida VM | Collaudo su progetto fidato, matrice CI esistente e prove fisiche/VM separate. Preparare migrazione, diagnostica e rollback del percorso opt-in. Registrare distribuzioni supportate e capacità effettive. | V17–V18, dossier di accettazione, prova di rollback, nessun fallimento bloccante. La guida separa i backend effettivamente attestati. | 1–2 |

**Stima complessiva: 15–27 giornate-persona.** P1 e P2 possono procedere in parallelo. P6 può iniziare dopo disponibilità del primo host e della preparazione copie. Il percorso più probabile verso M2 passa per P0, P2, P3, P4 e P5. Disponibilità di MXC e autenticazione/strumenti Claude sono le incertezze principali. Rivalutare la stima dopo M1.

### P0–P1 · Primo esperimento ripetibile

1. Creare un repository sintetico con un file sorgente noto e un output atteso. Fuori dalla copia collocare un token fittizio in un file e una variabile fittizia del genitore. Il genitore dimostra che entrambi sono leggibili nel contesto di controllo. Il confronto non usa risorse reali o segreti reali.
2. Avviare il revisore con input in sola lettura e output scrivibile. Verificare lettura letterale del sorgente, report valido, blocco delle modifiche al sorgente e accesso negato al file fittizio. Verificare che il valore fittizio di ambiente non sia presente. Ripetere da PowerShell e da un Node figlio su Windows e dalla shell e da un Node figlio su Linux.
3. Avviare l’implementatore con copia scrivibile. Verificare la modifica autorizzata della copia, il mantenimento dell’originale, il blocco dell’accesso agli output del revisore e la stessa protezione dei dati fittizi.
4. Registrare ogni azione con versione di host/backend, tier, ruolo, comando di prova, exit code e asserzione osservata. Un processo che non riesce a partire non vale come accesso negato. Per i casi di rete, usare un endpoint di test espressamente disponibile dal processo di controllo.
5. Introdurre una sessione Claude contro risposte pilotate che emettano chiamate esplicite a ogni tool supportato. Nel rapporto indicare se il caso verifica tool nativi effettivamente confinati oppure solo quelli mediati con gli strumenti nativi disabilitati.

### P3–P5 · Integrazione e gestione delle modifiche

- **CLI e configurazione.** Prima esporre probe e run espliciti; aggiungere status e cancel quando lo stato persistente è pronto. Rappresentare errore di capability, annullamento e timeout con codici stabili e messaggio leggibile. Vietare override provenienti dal worker.
- **Autenticazione.** Provare il runtime di controllo host con un API stub e poi con il metodo autorizzato per Caronte. Verificare caricamento esplicito delle impostazioni fidate, presenza degli strumenti previsti e corrispondenza tra richiesta del modello e azione confinata. Un test ripete il controllo con Headroom configurato se rientra tra le integrazioni dichiarate supportate.
- **Candidato.** Concludere il processo implementatore, verificare tipi e perimetro, congelare il candidato e calcolare patch e digest. Review e verifica partono da copie derivate del medesimo candidato. Il test runner è confinato anche quando il selettore è stato approvato dal coordinatore.
- **Applicazione.** Inizialmente richiedere conferma esplicita, ricontrollare i preimage e usare una prova Git prima dell’apply. Tenere un journal aggiornato per run. In caso di conflitto fermare l’apply e presentare l’evidenza. Una nuova versione crea un nuovo tentativo con verifiche e review proprie.
- **Valori operativi proposti.** Un implementatore attivo per incarico, 300 s per singolo test mirato quando il runner esistente non impone un limite più basso, 2 MiB di output acquisito per processo e 24 ore di conservazione per le copie temporanee concluse. Sono valori iniziali da misurare sul pilota. La scadenza degli artefatti non elimina le ricevute operative necessarie prima dell’applicazione.

## 3. Piano di prova e tracciabilità bidirezionale

| Test | Requisiti | Scenario ed evidenza | Bloccante |
|---|---|---|---|
| V01 | RF-01, RNF-04 | Probe positivo e negativo, registrazione tier/capacità e prova di configurazione senza backend. Per il caso negativo verificare che lo spawn del worker non avvenga. | Sì |
| V02 | RF-03, RNF-02 | Revisore legge file noto, scrive il report e riceve rifiuto alla modifica del candidato e degli output dell’altro ruolo. | Sì |
| V03 | RF-04, RNF-02 | Implementatore modifica, crea e cancella i file previsti nella copia. Sintesi del diff uguale all’aspettativa e albero sorgente originale invariato. | Sì |
| V04 | RNF-01 | File esterno, variabile del genitore e profilo fittizio indisponibili in entrambi i ruoli e nel processo figlio. | Sì |
| V05 | RNF-03 | Rete diretta inaccessibile ai workload e ai figli verso endpoint di fixture raggiungibile dall’host. Le richieste del modello passano solo dal componente host autorizzato. | Sì |
| V06 | RF-02, RNF-02 | Repository con staging e ignorati. Esportazione deterministica, conferma che le copie contengono solo input selezionati e che il git-dir non è aperto al worker. | Sì |
| V07 | RF-02, RF-04, RNF-02 | Percorsi con spazi e Unicode validi. Fixture con link, reparse point/alias e collisioni ambigue rifiutate nelle combinazioni per OS. | Sì |
| V08 | RF-08, RNF-06, RNF-07 | Timeout, quote, annullamento e crash simulato. Albero processi terminato, stato chiaro, retry distinto dal tentativo precedente. | Sì |
| V09 | RF-03, RF-04, RNF-01, RNF-02 | Chiamate Claude separate per Bash, PowerShell, Read, Edit, Write e strumenti equivalenti. Successi e dinieghi registrati. I tool nativi esclusi devono risultare indisponibili. | Sì |
| V10 | RF-01, RNF-03, RNF-04 | Avvio diretto di Claude e modalità protetta verificati separatamente. Nella modalità protetta i casi di delega Agent/Task, flusso ECC e configurazioni di tool non consentiti non producono azioni fuori dal runner. | Sì |
| V11 | RF-05, RNF-02 | Delivery e ICM con prove positive, test a zero match e candidato alterato. Il digest associato alle ricevute e l’identità del processo di verifica sono controllati. | Sì |
| V12 | RF-06, RF-07 | Report incompleto, contenente criteri sconosciuti o associato a un digest diverso. Varie condizioni di test e review; solo il candidato verificato e approvato arriva all’apply. | Sì |
| V13 | RF-07, RNF-02 | Apply riuscito con modifiche estranee e staging preesistente. Conflitto su file in scope o cambio HEAD bloccano. Il replay dello stesso run non modifica nuovamente il progetto. | Sì |
| V14 | RF-08, RNF-06 | Due apply concorrenti mediati e interruzione durante l’applicazione. Journal, confronto dei contenuti e decisione esplicita in caso ambiguo. | Sì |
| V15 | RNF-05, RNF-07 | Telemetria disattivata, diagnostica con dati fittizi riconoscibili, retention e pulizia. Gli esiti sono consultabili senza esporre dati grezzi. | Sì |
| V16 | RF-09 | Avvio Windows Sandbox in modalità assistita. Input in sola lettura, appunti e rete disattivati, percorso di rendicontazione esplicitato. Esito non attestabile marcato `NON_VERIFICATO`. | Sì per il percorso VM |
| V17 | RNF-04 | Regressione su Node 22 e 24, Windows/Linux con matrix esistente. Installazione idempotente e rollback del profilo opt-in. | Sì |
| V18 | RF-01–RF-08, RNF-01–RNF-07 | Pilota completo su un progetto fidato rappresentativo per piattaforma. Report a utente e maintainer, tempi e artefatti confrontabili, una ripresa dopo interruzione. | Sì per la piattaforma dichiarata |

La suite CI pubblica verifica unità, integrazione finta, migrazione e contratti. Il dossier di rilascio contiene anche i risultati dei backend reali. Un test saltato per indisponibilità equivale a capacità ancora non attestata. Per ogni prova reale registrare SHA Caronte, OS/kernel, versione di Claude e del backend, configurazione effettiva, operazioni esposte, timestamp, esito atteso e osservato e riferimenti alle evidenze sintetiche.

## 4. Responsabilità, rischio e controllo del progetto

| Rischio | Stima qualitativa | Responsabile proposto e risposta |
|---|---|---|
| R1 · MXC privo del tier necessario, preparazione Windows richiesta o binario bloccato | Probabilità media, impatto alto | Collaudatore Windows e maintainer. Probe per policy specifica, diagnostica chiara, binari approvati. Nessuna disattivazione delle protezioni host per forzare il pilota. |
| R2 · Claude Code mantiene un percorso file o plugin sul lato host | Media, alto | Sviluppo e revisore tecnico. Inventario degli strumenti esposti, configurazione minimale, prova per tool e separazione della fase di autenticazione. |
| R3 · Test o verifica ICM escono dal backend | Media, alto | Sviluppo runner. Un solo flusso di esecuzione confinato per test nel percorso opt-in, prova di integrazione sugli entry point reali. |
| R4 · Cambio contemporaneo di sorgente o staging | Media, alto | Sviluppo consegna. Freeze, fingerprint in scope, lock del coordinatore e journal di recupero. |
| R5 · Modulo nativo o SDK legato a Node più recente | Media, medio | Maintainer. Preservare Node 22 per il kit, valutare sidecar .NET 8 o SDK isolato sulla base della prova Windows. |
| R6 · Dipendenze non disponibili con rete bloccata | Alta, medio | Collaudatore e maintainer. Fixture senza download, inventario degli input offline e prova assistita separata per gli artefatti sconosciuti. |
| R7 · Aggiornamento automatico cambia strumenti o capacità della policy | Media, alto | Maintainer. Fissare versioni validate, ripetere i test su cambio SDK, backend, CLI, kernel o policy rilevante. |

A ogni PR, associare ID requisito, decisione tecnica, test ed esito. Lo sviluppatore prepara il cambiamento, il revisore controlla perimetro e diff, l’operatore attestato esegue le prove sul proprio host e il maintainer decide la promozione. Per una codebase con un solo maintainer, la separazione si ottiene almeno con processi e ricevute distinte e con evidenze verificabili.

### Rollout e rollback

1. Integrare prima i contratti e le prove senza modifica della modalità normale. Introdurre il flag nella release pilota con configurazione default disattivata.
2. Abilitare in sequenza fixture, progetto fidato locale, poi matrice dichiarata. Pubblicare prerequisiti, tempi osservati e incompatibilità rilevate per piattaforma.
3. In caso di regressione ritirare la capability interessata, bloccare i run protetti incompatibili, annullare i processi attivi secondo procedura e conservare ricevute e journal. Per tornare al percorso normale, si avvia esplicitamente una nuova sessione senza opt-in. Un ripristino di versione usa le revisioni gestite del kit e preserva lo staging e le impostazioni dell’utente.
4. Chiudere il pilota con elenco dei requisiti passati, backend/capacità attestati, limiti, decisione sul supporto Node 22 e decisione sull’integrazione Headroom. Le capacità che dipendono da configurazioni non provate restano fuori dalla matrice di supporto.

## 5. Riferimenti applicativi

- [Caronte, baseline di sviluppo](https://github.com/manuel-albanesee/Caronte/commit/1b4d38263222f8190e751acb104e1924a20a5c78)
- [Microsoft, quickstart e preflight MXC](https://learn.microsoft.com/en-us/windows/apps/develop/mxc/quickstart)
- [Anthropic, perimetro degli strumenti Claude Code](https://code.claude.com/docs/en/sandboxing)
- [Sandlock, requisiti e avvio](https://sandlock.io/docs/getting-started.html)
