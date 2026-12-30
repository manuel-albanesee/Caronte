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
