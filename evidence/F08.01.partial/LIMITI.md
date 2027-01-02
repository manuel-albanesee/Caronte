# F08.01 — prova installata Linux, parziale

Base `34fbe5d`, merge di M08.01 `37b4d3f`; M08.02–04 e F07 non sono certificati. Nessun progetto reale, attivazione, host produttivo o modifica di configurazione di sistema. Installazione vera in progetto temporaneo Linux, rimosso dopo il test. Node v24.24.0, Z3 4.13.3 dal kit dedicato, verificato con manifest. Tutti i moduli JavaScript caricati dal processo figlio sono nella radice installata; lo strumento Z3 è esterno al progetto e proviene dal kit formale dedicato.

## F08.01.01

Aggiunti `reservation.cjs`, `translation.cjs`, `core.cjs` alle liste esplicite installazione e bootstrap host. Il generatore installato produce un candidato reservation da specifica fissata; il fixture serializza soltanto la forma attesa in `guard.cjs`, non esiste qui una prova di un compilatore generale. Il parser indipendente installato ricostruisce la relazione dall'artefatto e Z3 restituisce `equivalent-in-domain`. Il dominio della traduzione è limitato agli interi 0..10 con stato iniziale valido; non prova equivalenza generale JavaScript né integrazione di rilascio. Bootstrap host effettivo non eseguito.

## F08.01.02

La mutazione di `<=` in `<` nell'artefatto viene verificata con Z3 e restituisce `counterexample`, atteso true e ottenuto false. Controesempio concreto osservato: consumed=0, reserved=0, quota=0, limit=0. L'esito blocca la validazione della traduzione, non dimostra l'intero gate di promozione.

## F08.01.03

Con solver assente simulato tramite opzione esplicita, il generatore restituisce `inconclusive` e la verifica `unavailable`. Il test confronta ricorsivamente nomi, tipi, modalità, mtime, ctime e SHA-256 dei file del progetto prima e dopo il processo; nessuna differenza osservata. È una prova di assenza di modifiche persistenti osservabili per questo percorso, non un monitoraggio completo delle syscall o di altri percorsi in modalità degradata.

## F08.01.04

Non eseguito: il downgrade sicuro con ledger riconciliato non è ancora stabilito. Non eseguire un rollback potenzialmente insicuro né considerare questo criterio superato.

## Esecuzione

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/synthesis-installed.test.cjs tests/m0801-distribution.test.cjs tests/dispatch-baseline.test.cjs tests/f0502-translation.test.cjs
```

9 passati, 0 falliti, 0 saltati (`tests.log`). Windows rinviato: nessun confronto semantico tra piattaforme e nessun criterio di uscita complessivo superato. Le prove sono diagnostiche e non autorizzano la promozione.

```text
277a7fb3fc9a20cfd8a868680472e84b38f617438d6e6bc7cd290a7d8d0838bb  install.cjs
6a06c21e172d1d501732ca46dc830f2840ce716468bf963864ed4609c38bb555  tools/formal-tools/host-bootstrap.cjs
fdea883f58d66a67272ab14dbbfe2126a6a0b3880cd714b6227b15d4ea9a22f5  tests/synthesis-installed.test.cjs
ad99c564a0aa4263c0b5450b1733f694fa1df36e16c345c5a7976512c250fc81  tests/fixtures/f0801-installed-probe.cjs
f7889fdde7620d31728ac766f0e0a4bad24ad64656b51837a9a598f04718c21d  formal/synthesis/reservation.cjs
04a383be1b025814be2bcbacf7a4c8f6c3808c21d2bf87202eb57b0c1bf145c5  formal/synthesis/translation.cjs
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  z3-4.13.3/bin/z3
```

## Riesecuzione dopo merge M08

La base `8217b61` integra M08 `8a09af2`, incluso il blocco conservativo del rollback `f15dbbf`. Gli elenchi di distribuzione conservano i tre moduli; le impronte di `install.cjs` e `host-bootstrap.cjs` cambiano rispetto alla prova originale riportata sopra per l'allineamento del merge:

```text
0a428725fbbe24126d13c4b3245a28ab2e93da0b00644f190c61329875a1727c  install.cjs
bf5e729236657740a2e0b026ab2623b07b335838d3f4e0a80794793c2c74721b  tools/formal-tools/host-bootstrap.cjs
```

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/synthesis-installed.test.cjs tests/m0801-distribution.test.cjs tests/m0803-rollback-gap.test.cjs tests/formal-bootstrap.test.cjs
```

9 passati, 0 falliti, 1 saltato (bootstrap in user namespace), dettagli in `merged-tests.log`. I quattro test di rollback coprono ledger incerto, schema grant sconosciuto, progetti Git e non Git con opzioni di bypass e schema ledger sconosciuto; il codice rifiuta ogni manifest v2 senza scrivere. Questa sospensione non equivale a un downgrade sicuro riuscito: F08.01.04 resta non eseguito. Altri limiti e prerequisiti sopra sono invariati.
