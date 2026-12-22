# 11 · Persistenza, contratti e migrazioni · P01

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Roadmap](15-Roadmap.md)

## Avvio locale

La cartella contiene [001-init.sql](001-init.sql) e [check.py](check.py). Da `doc/` eseguire `python check.py` oppure `py -3 check.py` su Windows. Python serve solo per la dimostrazione. La prova crea un DB temporaneo, controlla vincoli, saldo e riferimenti e poi lo rimuove. Il DDL iniziale è riportato anche in fondo.

Per il runtime usare Node.js e un adattatore SQLite scelto dopo una prova sulle versioni supportate dal kit. Esporre open, transaction, query, backup e close. Tenere il DB locale fuori dalla copia affidata al worker, in una directory privata del supervisore per cliente e progetto. Al primo avvio associare projectId, identità del repository e worktree canonico. Evitare di creare DB separati per due alias dello stesso worktree.

## Protocollo dei comandi

Esempio completo per la lettura di un progetto.

```json
{"v":1,"projectId":"salice","requestId":"req-0001","expectedVersion":0,"payload":{"operation":"inspect","include":["workers"],"maxAgeSeconds":30}}
```

- v accetta solo 1. ID opachi da 1 a 100 caratteri alfanumerici con trattino e underscore. Rifiutare campi imprevisti e payload oltre 256 KiB. File voluminosi passano per riferimento.
- L'identità proviene dalla sessione host. Confrontare ambito e permesso prima di restituire anche un risultato memorizzato. Chiave requests composta da attore, modulo e requestId. Il digest usa JSON UTF-8 con chiavi ordinate ricorsivamente, array in ordine e numeri interi sicuri.
- Per mutazioni, in BEGIN IMMEDIATE cercare la richiesta. Stessa chiave e digest restituiscono la risposta originale. Digest diverso produce CONFLICT. Solo per richiesta nuova verificare expectedVersion. Aggiornare stato, versione, evento e risposta insieme. In caso di errore eseguire rollback dell'intera transazione. Non tenere aperta una transazione mentre si attende un modello.
- Successo restituisce v, requestId, projectId, version, ok=true e data. Errore restituisce gli stessi identificatori, ok=false ed error con code, retryable, message e dettagli depurati. Codici di uscita proposti 0 successo, 2 input, 3 conflitto, 4 policy o budget, 5 temporaneo, 6 effetto incerto, 7 controllo negativo. Tenere stdout JSON separato dai log.
- Eventi append-only nel servizio. body include v, projectId, requestId, actor, versione e riferimenti. Usare orari UTC ISO a lunghezza fissa. Il cursore di ogni consumatore avanza dopo elaborazione. Un effetto esterno richiede chiave idempotente e tabella effects. Non promettere esecuzione esattamente una volta su sistemi indipendenti.

## Schema applicativo

| Oggetto | Conservazione | Invariante da applicare nel servizio |
|---|---|---|
| spec, plan, suite, trace | artifacts + contenuto JSON privato | Digest SHA-256 dei byte effettivi controllato prima di ogni consumo |
| component, release, incident, experiment | Revisioni in artifacts + eventi | Ultima revisione valida selezionata per ID logico e sequenza |
| Stato scheduler | tasks, edges, attempts, locks | Tutti i predecessori riusciti e prove fresche |
| Autorizzazioni | approvals | Consumo atomico per ambiente, azione, digest e scadenza |
| Costi | reservations, ledger | Solo transizioni consentite, rettifiche limitate all'importo iniziale |
| Effetti | effects | Riconciliare intent e unknown prima di riprovare |

Scrivere un artefatto in file temporaneo, chiuderlo, verificarne il digest e rinominarlo sullo stesso volume prima di registrare il riferimento. Rimuovere gli orfani solo dopo verifica che nessun run li usi. Vietare percorsi esterni e attraversamenti via link. Le tabelle sono un nucleo iniziale. Il SQL da solo non controlla cicli, permessi, firme, immutabilità dei file o transizioni di dominio.

## Claim transazionale

1. Verificare progetto active, prerequisiti e revisione del piano. Usare UPDATE condizionato su ready e fence atteso, con incremento di fence. Pretendere una riga modificata.
2. Inserire attempt. Per scritture acquisire locks anche se un altro tentativo in quarantena ha lasciato il task blocked. Qualsiasi conflitto annulla tutto.
3. Inserire la riserva, anche a zero per il fake. Registrare effetto intent, evento e risposta. Commit. Avviare il provider solo dopo conferma.
4. Alla chiusura confrontare fence e attempt, registrare il movimento e chiudere la riserva insieme. Liberare il lock solo dopo aver verificato la fine dell'albero di processi. Non riaprire una riserva chiusa.

## Aggiornamenti e prove

Abilitare foreign_keys su ogni connessione e impostare attesa limitata per DB occupato. Versionare migrazioni numerate con checksum. In manutenzione fermare claim, attendere drain e creare backup consistente tramite adattatore. Eseguire migrazione su copia e poi sull'originale. Verificare user_version, integrity_check, foreign_key_check, saldo e cursori. Su errore fermare il servizio e ripristinare il backup solo dopo confronto degli effetti esterni. Bloccare l'avvio di un binario più vecchio sullo schema nuovo.

Oltre alla prova inclusa, automatizzare in Node due connessioni concorrenti, disco pieno, interruzione tra file e commit, retry dello stesso requestId, corruzione di artefatto e ripristino su Windows e Linux. La prova Python copre i vincoli locali con una connessione.

## Migrazione iniziale proposta

```sql
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE project(
 id TEXT PRIMARY KEY NOT NULL, version INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(state IN ('active','paused','draining','blocked')),
 cap INTEGER NOT NULL CHECK(typeof(cap)='integer' AND cap>=0),
 singleton INTEGER UNIQUE NOT NULL DEFAULT 1 CHECK(singleton=1));
CREATE TABLE requests(
 key TEXT PRIMARY KEY NOT NULL, request_hash TEXT NOT NULL, response TEXT NOT NULL);
CREATE TABLE artifacts(
 id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL,
 uri TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), created_at TEXT NOT NULL);
CREATE TABLE tasks(
 id TEXT PRIMARY KEY NOT NULL, plan TEXT NOT NULL REFERENCES artifacts(id),
 mode TEXT NOT NULL CHECK(mode IN ('read','write')), worktree TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','ready','running','verifying','succeeded','failed','blocked','cancelled','stale')),
 priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 9), created_at TEXT NOT NULL,
 fence INTEGER NOT NULL DEFAULT 0, proof TEXT REFERENCES artifacts(id));
CREATE TABLE edges(
 task TEXT NOT NULL REFERENCES tasks(id), predecessor TEXT NOT NULL REFERENCES tasks(id),
 PRIMARY KEY(task,predecessor), CHECK(task<>predecessor));
CREATE INDEX successors ON edges(predecessor);
CREATE UNIQUE INDEX one_writer ON tasks(worktree)
 WHERE mode='write' AND state IN ('running','verifying');
CREATE TABLE attempts(
 id TEXT PRIMARY KEY NOT NULL, task TEXT NOT NULL REFERENCES tasks(id), fence INTEGER NOT NULL,
 provider TEXT NOT NULL, handle TEXT, lease_until TEXT NOT NULL, ended_at TEXT,
 UNIQUE(task,fence));
CREATE UNIQUE INDEX live_attempt ON attempts(task) WHERE ended_at IS NULL;
CREATE TABLE locks(
 worktree TEXT PRIMARY KEY NOT NULL, attempt TEXT UNIQUE NOT NULL REFERENCES attempts(id));
CREATE TABLE reservations(
 attempt TEXT PRIMARY KEY NOT NULL REFERENCES attempts(id), amount INTEGER NOT NULL
 CHECK(typeof(amount)='integer' AND amount>=0), pricing TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('open','pending','closed','released')));
CREATE TABLE ledger(
 ref TEXT PRIMARY KEY NOT NULL, attempt TEXT NOT NULL REFERENCES reservations(attempt),
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer'), source TEXT NOT NULL,
 reverses TEXT REFERENCES ledger(ref), CHECK(amount>=0 OR reverses IS NOT NULL));
CREATE VIEW available AS SELECT cap
 - COALESCE((SELECT SUM(amount) FROM ledger),0)
 - COALESCE((SELECT SUM(amount) FROM reservations WHERE state IN ('open','pending')),0)
 AS balance FROM project;
CREATE TRIGGER reserve_limit BEFORE INSERT ON reservations
 WHEN NEW.state<>'open' OR NEW.amount>COALESCE((SELECT balance FROM available),-1)
 BEGIN SELECT RAISE(ABORT,'BUDGET_BLOCKED'); END;
CREATE TABLE events(seq INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT UNIQUE NOT NULL,
 kind TEXT NOT NULL, entity TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE cursors(consumer TEXT PRIMARY KEY NOT NULL, last_seq INTEGER NOT NULL);
CREATE TABLE approvals(id TEXT PRIMARY KEY NOT NULL, actor TEXT NOT NULL,
 action TEXT NOT NULL, target TEXT NOT NULL, digest TEXT NOT NULL,
 expires_at TEXT NOT NULL, used_at TEXT);
CREATE TABLE effects(id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL,
 target TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('intent','confirmed','unknown','rejected')),
 remote_ref TEXT, evidence TEXT REFERENCES artifacts(id));
PRAGMA user_version=1;
COMMIT;
```

## Registro delle decisioni

Usare events con kind decision.recorded e body versionato. Associare fase, decisione, motivo operativo, riferimenti, esito e attore autorizzato. Esportare TSV come vista rigenerabile, evitando log duplicati. Escludere conversazioni integrali, credenziali e ragionamenti privati. Il registro minimo per la consistenza del run rimane separato dalla telemetria facoltativa.

**Collaudo PS-11** — Due esportazioni dello stesso intervallo coincidono. Una rettifica aggiunge un evento collegato senza riscrivere la decisione.

Riferimenti pstack · [show-me-your-work](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/show-me-your-work/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
