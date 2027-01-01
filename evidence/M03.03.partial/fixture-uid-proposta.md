# Proposta di fixture UID separati per la pubblicazione v3

Questa proposta non è una prova eseguita e non abilita la concessione in produzione.

1. Il container crea un progetto dedicato di proprietà dell'orchestratore UID 1001, GID primario 2000. La directory dello stato e tutti i suoi file restano scrivibili soltanto dal proprietario; il gruppo 2000 può leggere esclusivamente i piani e le premesse necessarie al builder. I file e le directory di stato non devono mai essere scrivibili dal gruppo o dal worker.
2. Il broker usa UID worker 1000 e GID primario 2000. Il builder non privilegiato ottiene quindi soltanto la lettura delle premesse condivise, inclusi manifest, piano, policy e ricevute. La fixture verifica esplicitamente con questo UID che scrittura, rename e rimozione dello stato falliscano.
3. Gli output modificabili dal worker stanno in una directory distinta dalle premesse e dai controlli. I permessi di scrittura sono confinati a tale directory; non si applicano allo stato, al manifest, alla policy o agli input immutabili.
4. Se Git richiede safe.directory, il test monta in sola lettura un file di configurazione di sistema creato appositamente per il container e contenente esclusivamente il percorso del repository temporaneo. Non modifica la configurazione globale del sistema produttivo. La fixture deve verificare che un secondo percorso non sia accettato implicitamente.
5. L'orchestratore autenticato chiede al broker una decisione nuova e ne passa il riferimento alla transizione di pubblicazione separata. Il test controlla grant v3, identità, binding, diniego per policy/input cambiati e assenza di scrittura dello stato da parte del worker. Nessuna risposta broker viene costruita dal test.
6. La prova della pubblicazione iniziale non dimostra l'intero ciclo: prima di abilitare l'API reale, begin e complete devono passare da una mediazione host autenticata, poiché il worker non può scrivere lo stato dell'orchestratore. Va anche verificata la gestione di replay e interruzioni.

La fixture attuale crea il repository come UID worker e non soddisfa questa separazione. Docker non è disponibile localmente: nessuno dei passi sopra è stato eseguito o dichiarato superato.
