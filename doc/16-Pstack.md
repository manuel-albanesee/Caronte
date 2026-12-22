# Integrazione di pstack in Caronte

[Indice](README.md) · [Roadmap](15-Roadmap.md) · [Catalogo](17-Catalogo.md)

Specifica progettuale 1.1. Riferimento esterno [pstack di Lauren Tan](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/README.md). Le idee vengono adattate ai controlli del Core. Queste proposte non attivano nuove funzionalità nel runtime. Le sigle P00–P13 indicano fasi, non livelli di priorità.

## Cosa tenere e cosa aggiungere

| Funzione attuale di Caronte | Proposta | Fase e verifica |
|---|---|---|
| FSR indicizza competenze, agenti e comandi | Indicizzare anche metodi, principi e componenti | P03, P09 · PS-02, PS-07 |
| ICM conserva stato e ricevute | Aggiungere ipotesi e checkpoint | P04 · PS-03 |
| Delivery congela e verifica una patch | Riprodurre i rilievi sul candidato | P06 · PS-05 |
| Routing e profili | Assegnare ruoli indipendenti e confrontare alternative | P04, P05, P10 · PS-04, PS-12 |
| Telemetria locale | Collegare decisioni, prove ed esiti | P01, P11 · PS-11, PS-10 |
| TDD e ub-mode | Correggere classi di errore e misurare le istruzioni | P00, P12 · PS-09, PS-14 |
| Brief con vincoli e fatti | Ricostruire decisioni, contratti impliciti e impatto con Teseo | P02, P08 · PS-01, PS-06 |

## Percorso di un difetto

```mermaid
flowchart TD
 A["Intento e caso negativo"] --> B["Metodo da FSR"]
 B --> C["Contratti e impatto"]
 C --> D{"Alternative giustificate?"}
 D -->|Sì| E["Arena isolata"]
 D -->|No| F["Worker singolo"]
 E --> G["Candidato congelato"]
 F --> G
 G --> H["QA e riproduzione"]
 H -->|Superato| I["Decisione e consegna"]
 H -->|Errore| J{"Stessa ipotesi fallita due volte?"}
 J -->|No| K["Correzione mirata"]
 J -->|Sì| L["Prova discriminante"]
 L -->|Esito utile| C
 L -->|Inconcludente| M["Blocco motivato"]
 K --> G
```

### 1. Prima della modifica

Confermare l'effetto visibile e un caso che deve restare valido. Architect parte da un esempio di chiamante. Per un pagamento, una seconda chiamata con la stessa chiave deve restituire la registrazione esistente. Per un importo diverso serve una decisione esplicita. Acquisire il contratto prima di scegliere una strategia di persistenza.

Blast Radius cerca consumatori di schema, payload JSON, eventi, versioni di librerie, feature flag e processi asincroni oltre ai chiamanti diretti. Formulare il fatto decisivo, per esempio che tutti gli ingressi condividano lo stesso vincolo di unicità. Provare due ingressi diversi. Registrare rischi confermati, esclusi e irrisolti. La scala di prova distingue 1 ipotesi, 2 fonte localizzata, 3 percorso dimostrato, 4 test sul codice e 5 riproduzione nell'applicazione. Un numero alto non sostituisce la revisione del perimetro.

### 2. Supervisione delle correzioni

Nel futuro `factory/runner/premises.cjs` raggruppare tentativi per task, ipotesi, controllo e revisione del problema. Ignorare le riconsegne dello stesso evento. Con due correzioni distinte fallite, richiedere una prova che produca risultati diversi se la premessa è falsa. Un errore infrastrutturale segue il retry tecnico separato. Non azzerare il budget cambiando etichetta all'ipotesi.

```json
{"taskId":"T2","hypothesisId":"H4","gateId":"PAY-02","failedAttempts":["A2","A3"],"state":"probe_required","assumption":"I due ingressi condividono la chiave","probeRef":"compare-keys-1"}
```

Se la premessa è falsa, invalidare il piano dipendente e aprire una nuova ipotesi collegata. Se è confermata, autorizzare una strategia distinta entro i limiti residui. Se il risultato è incerto, conservare il blocco e la domanda precisa. Un checkpoint include prossima azione, digest dell'input e delle prove, effetti pendenti e costo residuo. Alla ripresa ricontrollare lo stato reale prima di usare la nota.

### 3. Arena e Swarm

Arena confronta più soluzioni allo stesso problema. Swarm distribuisce sottoproblemi indipendenti. Usare un singolo worker per attività ordinarie. Valutare Arena per un refactoring rischioso, un problema di prestazioni o una scelta architetturale con alternative verificabili. Attivarla solo con budget, isolamento e criteri comuni disponibili.

1. Congelare baseline, criteri, risorse massime e suite separata. Includere le modifiche locali pertinenti con le stesse esclusioni per ogni copia.
2. Assegnare a ogni candidato un proprio worktree, run ICM e limite. Nascondere le soluzioni altrui durante lo sviluppo. Ogni worktree ammette un solo writer.
3. Scartare candidati con criteri obbligatori falliti, violazioni o prove obsolete. Se non ne rimane nessuno, riportare il fallimento.
4. Valutare in cieco con una rubrica fissata prima delle prove. Esempio sperimentale su scala 0–100 per dimensione, correttezza 35%, manutenibilità 20%, robustezza dei test 15%, prestazioni 10%, semplicità 10%, costo 10%. Definire prima come normalizzare le misure. Con dati mancanti sospendere la graduatoria. Risolvere parità con minore complessità e poi costo.
5. Selezionare una base. Ogni miglioramento importato da un concorrente genera un nuovo digest. Rieseguire tutte le prove rilevanti e la review prima di applicare. Per Swarm verificare i contratti tra parti anche dopo l'aggregazione.

### 4. Interrogate e verifica indipendente

Il modulo proposto `factory/qa/adversarial-review.cjs` assegna ai reviewer obiettivi separati come logica, regressioni e autorizzazioni. Ogni revisore riceve intento, patch congelata e fixture sintetiche. Restituisce una riproduzione senza correggere il candidato.

```json
{"findingId":"F-001","candidateRef":"build-7","criterion":"AC-01","testRef":"PAY-02","expected":{"payments":1},"actual":{"payments":2},"evidenceRef":"evidence-12","state":"reported"}
```

L'host risolve testRef nel catalogo autorizzato, verifica digest di suite e candidato ed esegue in isolamento su dati puliti. Registrare comando effettivo, ambiente ed esito depurato. Se il difetto viola il criterio ed è riprodotto diventa confirmed. Se il candidato è cambiato diventa stale. Se non si riproduce resta unconfirmed con motivo. Distinguere test intermittente da problema ambientale. Raggruppare per causa conservando i riferimenti di tutti i reviewer. Una review senza rilievi confermati non implica copertura completa. Escalare i rischi critici irrisolti.

### 5. Decisioni e memoria

Show Me Your Work alimenta un solo registro di decisioni osservabili. Collegare l'evento agli artefatti ICM, usare una proiezione Teseo per Why e una vista per il centro di controllo. Esempio illustrativo del contenuto di un evento.

```json
{"v":1,"projectId":"salice","requestId":"req-7","actor":"supervisor","version":8,"phase":"P06","decision":"hold","reason":"Seconda registrazione riprodotta","evidence":["F-001","evidence-12"],"result":"blocked"}
```

Quando una fonte storica manca, separare motivazione ipotizzata da fatto accertato. Le chat private sono escluse salvo abilitazione esplicita per quel perimetro. Il registro conserva riferimenti minimi e segue le revoche del progetto.

### 6. Correct, Reflect e No Prose

Considerare ricorrente una classe con almeno due episodi distinti. Individuare il livello più efficace fra eliminazione della causa architetturale, tipo, validatore, lint, test di comportamento e istruzione di giudizio. Per esempio, un indice FSR incompleto per plugin locali richiede una fixture in cui il registro installato è vuoto e il plugin è presente nel progetto. Dimostrare il difetto nella versione precedente e il successo nella nuova. Associare regola, controllo, caso storico, responsabile ed eventuale scadenza dell'eccezione.

Per No Prose inventariare istruzioni sempre caricate, byte, token misurati, frequenza, costo e controllo equivalente. Spostare le indicazioni specifiche in schede su richiesta. Confrontare i tre bracci descritti nel [benchmark](14-Benchmark.md). Prima della prova stabilire la soglia e conservare sempre i vincoli essenziali. Il pilota usa almeno tre repliche isolate per condizione e compito. Se i risultati sono incerti mantenere la versione precedente. Valutare anche quanto costa correggere un errore causato da una rimozione.

Reflect propone una procedura da una consegna riuscita. Automate Me ne può ricavare una preferenza privata versionata. Nessuna promozione globale senza validazione, decisione tracciata e possibilità di tornare all'indice precedente.

## Interfacce da progettare

I seguenti comandi sono esempi futuri. Non sono disponibili in Caronte 2.4.0.

```sh
caronte context audit
caronte context benchmark
caronte context optimize --dry-run
caronte learn mistakes
caronte learn recurring
caronte learn propose-fixes
caronte learn validate
caronte arena run --candidates 3
```

Questi possibili alias dovranno usare lo stesso dispatcher, le autorizzazioni e i limiti di `caronte factory`. I comandi di analisi producono report. Ogni modifica di policy richiede un passaggio separato di approvazione.

## Adozione e ritorno alla baseline

Iniziare in sola osservazione. Introdurre nell'ordine registro e misure, controllo premesse, verifica avversariale, confronto delle istruzioni, catalogo, impatto e infine Arena. Ogni estensione ha un interruttore separato. In caso di regressione interrompere nuove partenze, riconciliare i tentativi e ripristinare le configurazioni e gli indici congelati. Mantenere le protezioni del Core. Evitare un secondo orchestratore, la cancellazione generalizzata dei commenti, commit non richiesti, dipendenze obbligatorie da Cursor e caricamento permanente di tutti i principi.
