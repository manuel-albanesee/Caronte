# M08.01 — distribuzione, prova Linux isolata

Base di prova `9b76588` (comprende F07.03, il cui criterio integrato non è certificato). Progetto e checkout precedente sono creati sotto una directory temporanea e rimossi dal test; nessun progetto utente, configurazione di sistema o attivazione produttiva. Sistema Linux, Node v24.24.0, Z3 4.13.3 reale dal kit formale dedicato; la risoluzione controlla il digest nel manifest.

## M08.01.01 — parziale

`install.cjs` elenca esplicitamente le dipendenze di sintesi, incluso lo snapshot richiesto; `host-bootstrap.cjs` le copia nel runtime host. Il test controlla byte e appartenenza a `extraAssets` per i dieci file indicati. Non costituisce prova esaustiva di ogni percorso o funzione distribuita; il bootstrap amministrativo effettivo non è stato eseguito.

## M08.01.02 — parziale

Installazione pulita reale in directory Linux temporanea con `install(root,false,null,true)`. La prova importa i moduli dal progetto installato e verifica che ogni modulo JavaScript caricato sia sotto tale radice. La prova Windows è rinviata e non è stata simulata.

## M08.01.03 — parziale

Checkout locale temporaneo di `d75f0f5`, installazione nel progetto temporaneo e aggiornamento alla versione corrente con `updateProject`. Una policy host personalizzata separata (`maxTasks:17`), una policy locale (`maxTasks:8`) e una ricevuta sintetica preesistente conservano i byte; la policy effettiva resta identica. La policy host è un fixture passato esplicitamente a `loadPolicy`, non una configurazione host reale. Non sono stati verificati tutti gli stati di aggiornamento incompatibili.

## M08.01.04 — parziale

Nel processo figlio con working directory nel kit installato, `repair` restituisce `found-in-domain` e `cegis` restituisce `proved-in-b01-domain` usando Z3 reale; `constrainProfiles` restituisce `FV_PROFILE_EMPTY` per profilo incoerente. Sono chiamate dirette di componenti installati, non una catena di ammissione, enforcement o pubblicazione protetta end-to-end. Nessuna prova generale del codice JavaScript deriva dalla verifica B01.

## Esecuzione e limiti

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/m0801-distribution.test.cjs tests/formal-bootstrap.test.cjs
```

4 passati, 0 falliti, 1 saltato (bootstrap in user namespace), dettagli in `tests.log`. Senza la variabile il solver non è stato trovato e i due test M08.01 hanno correttamente fallito con `unavailable`.

Un'esecuzione più ampia comprendente `tests/install-distribution.test.cjs` ha dato 14 passati, 12 falliti e 1 saltato su 27 test; i due test M08.01 sono passati. Diversi errori riportano il rifiuto «host e verificatore non separati dal worker», uno un commit Git fallito e uno un journal assente. Non sono stati diagnosticati tutti né corretti in questa prova; non si afferma che la suite completa passi. Windows, bootstrap host reale, integrazione protetta e criterio di uscita complessivo rimangono aperti.

SHA-256:

```text
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  z3-4.13.3/bin/z3
92d3cbe422dd495cb6f3e047e1b9d166f7563b1e72b4ff3f9e8d49ccce4f8248  tests/m0801-distribution.test.cjs
826fb762324d7590bfd29d6941f895837205e93f5e12f5f6897f6e0cd8ab2cfd  tests/fixtures/m0801-installed-probe.cjs
```

## Backport delle dipendenze F08.01

Sulla base `eabd070` sono stati aggiunti ai due elenchi espliciti `reservation.cjs`, `translation.cjs` e `core.cjs`. Il test M08.01 aggiornato controlla anche questi tre file byte per byte dopo installazione pulita. La ripetizione del comando sopra ha prodotto **4 passati, 0 falliti, 1 saltato** (bootstrap user namespace), registrata in `backport-tests.log`. I risultati e le impronte nella sezione precedente si riferiscono alla prova originale; il bootstrap host reale rimane non eseguito. Non è stato modificato il blocco del rollback.

SHA-256 dopo il backport:

```text
0a428725fbbe24126d13c4b3245a28ab2e93da0b00644f190c61329875a1727c  install.cjs
bf5e729236657740a2e0b026ab2623b07b335838d3f4e0a80794793c2c74721b  tools/formal-tools/host-bootstrap.cjs
3a23020f7667180b443e65eac18c60383ac54bc9beaa35c922e4ffd3a3952d12  tests/m0801-distribution.test.cjs
826fb762324d7590bfd29d6941f895837205e93f5f6897f6e0cd8ab2cfd  tests/fixtures/m0801-installed-probe.cjs
```
