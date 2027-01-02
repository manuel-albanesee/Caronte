# Verifica locale e ripristino del kit

Questa guida descrive le prove preliminari del branch M08. Il percorso di ammissione certificata è sperimentale e non è attestato per la produzione: la soluzione protetta non è ancora collegata interamente a planner, delivery e autopilota.

## Installazione e diagnosi

In un progetto di prova, eseguire `caronte install-project`, quindi `caronte install-project --verify`. Il secondo comando controlla anche la presenza e le impronte degli strumenti formali. Per esaminare la configurazione usare `caronte formal doctor --json`; per verificare un piano senza avviare una delega usare `caronte formal plan <plan.dag.json|run.json> --json`. Un risultato SAT riguarda il piano verificato e non certifica da solo l'autorizzazione al dispatch.

La scrittura protetta richiede policy e componenti host separati dal worker, isolamento e verificatore affidabile. Se doctor o il gate segnala un host non affidabile, mantenere il diniego e correggere il provisioning host: non sostituire la policy protetta con una copia nel progetto. `plan-result.json` è diagnostico e non è un'autorizzazione.

## Ripristino

Sospendere nuove attività, chiudere le deleghe e conservare ledger, journal e ricevute. Eseguire prima `caronte rollback --dry-run` nel progetto e controllare il backup e gli eventuali conflitti; solo dopo usare `caronte rollback` oppure specificare un backup con `caronte rollback <backup>`. Il comando rifiuta i file cambiati e le deleghe aperte. Non ripristina automaticamente le dipendenze esterne né migra lo stato di grant, budget o autopilota: se la versione precedente non sa leggere lo stato residuo, fermare il downgrade e completare il recupero con il runtime corrente.

## Evidenze e limiti

La fixture Linux ha verificato la presenza dei moduli formali nel progetto installato e casi di rollback, inclusi conflitti e delegazioni aperte. Nel run registrato 16 test sono passati e 12 sono falliti nei flussi di delega e nelle fixture successive; consultare `evidence/M08/distribution.log` per i singoli esiti. La misura in `evidence/M08/local-measure.json` riguarda una sola funzione in processo, non il tempo end-to-end né un confronto con la baseline.

Non sono attestati installazione e rollback su Windows, aggiornamento dalla revisione prevista con policy personalizzata, esecuzione positiva su host protetto, benchmark comparativo, ciclo observe o pilota enforce. Nessun rilascio è stato eseguito.

## Verifica Windows e ICM da eseguire sul PC

Questa procedura è rinviata all'esecuzione sul PC dell'utente: non è stata eseguita su Windows per questa revisione. Usare una copia Git di prova della revisione integrata da valutare e un progetto Git sacrificabile, senza credenziali o dati reali. Annotare commit esatto e modifiche locali; non assumere che il numero di commit dell'esempio sia quello della futura release. Servono Node e Git funzionanti, gli strumenti formali verificati e le dipendenze richieste dalle prove. Provisioning e configurazione del kit devono avvenire secondo le istruzioni della revisione esaminata; non modificare ACL, protezioni di sistema o policy per forzare un risultato positivo.

Da PowerShell, nella **radice del clone**, acquisire versione, stato e test mirati (registrare anche eventuali errori e il codice di uscita di ciascun comando):

```powershell
git rev-parse HEAD
git status --short
node --version
git --version
node --test --test-reporter=tap tests/m03-admission-windows.test.cjs tests/icm-cli.test.cjs tests/icm-stamp.test.cjs tests/formal-icm-verify.test.cjs 2>&1 | Tee-Object -FilePath windows-icm-tests.log
$LASTEXITCODE
```

Il caso `Windows reale nega la registrazione e l’uso del broker POSIX` deve essere eseguito, non saltato, e verificare `FV_ADMISSION_UNTRUSTED` e `FV_ADMISSION_BROKER_UNAVAILABLE` tramite il test. Il primo caso forza `process.platform` e non sostituisce la prova su Windows reale. Un test saltato, un tool assente o un errore è un risultato incompleto, non un successo. I test ICM usano fixture temporanee; alcuni simulano policy host e non dimostrano ACL reali o ammissione end-to-end.

Nel **progetto di prova**, dopo una installazione autorizzata del kit di quella stessa revisione, eseguire questi comandi tramite il clone (sostituire `$Kit` con il percorso assoluto al clone; `run.json` con un manifest ICM di prova esistente e `fase` con un suo ID):

```powershell
node "$Kit\caronte.cjs" install-project --verify
$LASTEXITCODE
node "$Kit\caronte.cjs" formal doctor --json
$LASTEXITCODE
node "$Kit\caronte.cjs" formal plan run.json --json
$LASTEXITCODE
node .claude\routing\icm.cjs status run.json
$LASTEXITCODE
node .claude\routing\icm.cjs gate run.json fase
$LASTEXITCODE
node .claude\routing\icm.cjs check run.json fase
$LASTEXITCODE
```

`formal plan` richiede un DAG o manifest supportato e Z3 verificato: SAT riguarda quel piano, non autorizza una delega. `status` legge lo stato; `gate` controlla la prontezza; **`check` esegue il comando `verify` definito nel manifest e scrive log e ricevuta**: prima leggere e approvare quel comando, e usare solo file di prova. Registrare JSON, errori e codici di uscita: per `formal`, 0 indica controllo riuscito, 1 requisito assente o piano bloccato, 2 uso errato. Per ICM, errore esce con 1; la ricevuta e il log nella directory `.state-<runId>` del manifest vanno conservati, controllando anche l'eventuale indicazione `simulated` e gli skip del verificatore. Modificare un input o contratto di prova dopo un pass e richiamare `status`: verificare che la ricevuta non risulti più attuale; conservare i due esiti. Non alterare una ricevuta per farla passare.

**Prerequisito Windows ancora aperto:** il codice corrente nega il broker POSIX su Windows; non è disponibile qui una prova di broker Windows nativo con ACL, identità del processo, separazione worker/orchestratore e attribuzione di sessione e ruolo per richiesta. Un test positivo dei comandi sopra non colma questo requisito. Quando esisterà una versione che lo implementa, saranno necessarie prove reali con utenti distinti, ACL effettive, richieste non autorizzate, replay, revoca e crash, senza affidarsi a UID dichiarati o variabili d'ambiente. Fino ad allora i dinieghi host sono attesi e non vanno aggirati.

Raccogliere in un dossier privato commit e stato Git, versione/build Windows, versioni Node e Git, impronte degli strumenti, comandi, codici di uscita, log completi, conteggio di pass/fail/skip e ricevute ICM con relativo manifest e input di prova. Rimuovere segreti e dati personali prima di condividerli. Conservare separatamente i log di eventuali errori di installazione, senza presentarli come verifica riuscita.

Anche fuori Windows rimangono da attestare trasporto nativo autenticato per richiesta, admission e lifecycle integrati, autorità e rilascio, coordinamento di manutenzione e budget, recupero e downgrade, installazione/migrazione, confronto benchmark e pilota observe/enforce. Le prove locali sono circoscritte alla revisione e all'ambiente usati. **Per la revisione integrata corrente il rollback è bloccato fail-closed con `ROLLBACK_UNSAFE`, anche in dry run**: l'istruzione di ripristino precedente non autorizza a forzarlo. Non modificare la guardia per completare la procedura.
