# Controlli formali: stato operativo

Questa guida descrive il checkout di sviluppo e le verifiche delimitate dalle ricevute. Non certifica un kit installato pulito, un percorso completo di ammissione o un rollback sicuro. La distribuzione integrata è ancora in preparazione.

## Ammissione, certificato e consultazione

Nel percorso di delega scrivibile, `delivery.authorize` verifica prima il confine host degli effetti protetti. Se la richiesta include un riferimento a una soluzione schedule (`scheduleRef`), ricontrolla le premesse e la corrispondenza della richiesta, quindi richiede l'ammissione host prima di prenotare quota o creare il grant. Il certificato lega la richiesta e il contesto alla soluzione, ma un JSON o il suo digest non costituiscono autorità: è necessario il registro host protetto e la verifica delle premesse. Nel codice attuale `requireGrantReady` resta deliberatamente chiuso con `FV_ADMISSION_GRANT_UNAVAILABLE`; un test del solo helper di pubblicazione non dimostra l'autorizzazione completa.

Senza `scheduleRef` quel ramo di certificazione della soluzione non viene invocato; restano i controlli storici di policy, identità, baseline, budget e confine host applicabili alla richiesta. Questa distinzione non è una concessione a eliminare il riferimento alla soluzione per aggirare i controlli. `consultPlan` senza autorità è diagnostico; quando si richiede autorità e questa manca, il gate nega con `FV_SCHEDULE_AUTHORITY_UNAVAILABLE`. In observe, la composizione delle decisioni conserva il diniego storico e registra le divergenze, ma la sola funzione di composizione non dimostra che un ciclo completo sia privo di effetti. Gli effetti protetti non diventano autorizzati perché una consultazione è favorevole.

## Profilo diverso dalla soluzione: esempio di test

Da un checkout di sviluppo con Node e gli strumenti formali installati in una HOME dedicata, eseguire il test mirato:

```sh
HOME=/percorso/alla/home-dedicata node --test --test-name-pattern='hook confronta la scelta Z3 con worker, consegna e perimetro ICM' tests/dispatch-baseline.test.cjs
```

La fixture legge il profilo scelto dalla soluzione, costruisce una richiesta con l'altro profilo e verifica il rifiuto `FV_DISPATCH_PROFILE`. Il test passa se intercetta il codice atteso; non stampa necessariamente un errore visibile. Su Linux nel checkout di sviluppo è passato con Z3 presente. Usa fixture host e sostituisce `requireGrantReady`: **non è una prova di ammissione host o di kit installato**.

Per una richiesta reale, confrontare il profilo del worker e del piano di consegna con il profilo del task nella soluzione corrente; usare quello selezionato e ricreare la richiesta. Se la soluzione o le sue premesse non sono più valide, ricostruire il piano tramite il percorso autorizzato; non modificare a mano il certificato e non aggirare il controllo.

## Matrice delle evidenze

| Evidenza | Cosa verifica | Confine |
|---|---|---|
| Lean: budget e ammissione pura | Proprietà dei modelli e assiomi dichiarati; il job Lean M07.03 ha compilato i teoremi e confrontato i vettori sul commit CI documentato | Non prova filesystem, identità host o runtime; il modello di ammissione usa identità già validate |
| TLC `ScheduleLifecycle` | Ricerca finita: modello 79 stati generati/41 distinti, mutante 16/10 con violazione `SafeRevision` | Domini e transizioni astratti, non prova concorrenza del runtime o progresso generale |
| Z3 | Soddisfacibilità di predicati e testimoni nell'ambito della query; M07.02 confronta 80 piani piccoli con enumerazione | La codifica e i limiti sono ipotesi; un esito solver non certifica da solo il codice o l'ambiente |
| Test JavaScript e fixture host | Eseguono i casi indicati nelle ricevute, incluse alcune mutazioni e guard reali | Fixture simulate e skip sono esplicitati; i passaggi in container non certificano la catena di produzione completa |
| Misure M08.02 | Tempi e numero di solve dei campioni locali registrati | La fixture attuale M00 registra zero solve contro uno o due per invocazione nella baseline: p95 non confrontabili; nessuna affermazione di risparmio |

I dettagli riproducibili e le impronte sono nelle ricevute `docs/evidence/m07-01/README.md`, `docs/evidence/m07-02/README.md`, `docs/evidence/m07-03/README.md`, `docs/evidence/m07-04/README.md` ed `evidence/M08.02/README.md`.

## Migrazione e rollback: blocco aperto

**Non considerare sicuro un downgrade sulla base del solo comando rollback.** Nel test diagnostico Linux M08.03 una prenotazione incerta non ha impedito il ripristino dei file del kit: il ledger è rimasto invariato, ma non è stata provata la compatibilità della versione precedente. Mancano una sospensione delle ammissioni coordinata col lock, uno snapshot coerente e la verifica del runtime precedente; il downgrade sicuro resta da realizzare. Il test usa repository temporanei e policy simulata. I risultati Windows sono rinviati, non superati.

`caronte rollback [<backup>] [--dry-run]` ora rifiuta tutti i backup con manifest versione 2 con `ROLLBACK_UNSAFE`, prima di qualsiasi scrittura. Il blocco vale anche per progetti Git legacy e senza Git: non esiste una prova affidabile di sospensione, e nessuna opzione lo aggira. I manifest precedenti sono rifiutati con `ROLLBACK_LEGACY`; nomi e backup assenti continuano a essere validati. La prova a vuoto non produce un piano.

Finché il downgrade sicuro e le prove integrate non sono completati, mantenere il sistema nello stato corrente e trattare eventuali prenotazioni o grant incerti come aperti; non forzare il ripristino né assumere che una versione precedente legga lo stato. Le procedure di migrazione e recupero riproducibili su kit pulito devono ancora essere verificate su entrambi i sistemi.
