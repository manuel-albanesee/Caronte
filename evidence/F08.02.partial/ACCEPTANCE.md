# F08.02 — verbale locale di accettazione: RIFIUTATA

Base documentale iniziale: `5abb5fa`; aggiornamento sul checkout `76686e4` dopo integrazione M08 `8217b61`. Questo verbale non è una code review, non approva un rilascio e non modifica il sistema. Il piano richiede F08.01.04 come ingresso: tale prerequisito non è certificato. La CI formale complessiva è rossa e la prova integrata resta incompleta. Le evidenze sotto attestano soltanto ciò che indicano i rispettivi log e commit; non trasferiscono automaticamente un risultato da un commit a un altro. Le responsabilità sono ruoli/componenti proposti, non persone effettivamente nominate.

## Registro delle proprietà

I registri sono `formal/properties.json` (F01–F11), `formal/criteria/properties.json` (T01–T02), l'inventario `formal/synthesis/inventario.md` e il pilota B01–B06 nel piano `Caronte-Piano-Sintesi-Verificata.md` (§ Pilota riproducibile). Le lettere F indicano qui le proprietà del registro storico, non le fasi omonime del piano di sintesi. La colonna livello indica l'evidenza massima disponibile in forma delimitata, non la certificazione della proprietà nell'intero sistema. I test associati nel registro sono procedure da rieseguire; la loro presenza non prova che siano verdi sul checkout corrente. Per i risultati già osservati usare le ricevute citate, non inferirli dalla tabella.

| Proprietà | Componente responsabile proposto | Procedura di riesecuzione / evidenza | Livello e limite ottenuto |
|---|---|---|---|
| F01 una delega/worker per generazione | grant e planner | `node --test tests/grant-concurrency.test.cjs tests/plan.test.cjs tests/planner-z3.test.cjs`; registro TLC | modello e test su casi; nessuna attestazione E2E corrente |
| F02 permessi legati a sessione, generazione, policy | grant, dispatch e host | `node --test tests/grant-concurrency.test.cjs tests/dispatch-traces.test.cjs tests/m02-dispatch.test.cjs`; `docs/evidence/m07-04/README.md` | modello finito e fixture; broker/trasporto reale non certificato |
| F03 intersezione risorse | isolamento e policy host | `node --test tests/isolation-boundary.test.cjs tests/isolation-enforce.test.cjs` | test limitati all'ambiente; isolamento Windows non verificato |
| F04 PTC sola lettura e input autorizzati | autorizzazione PTC | `node --test tests/ptc-authorize.test.cjs tests/formal-f04-t12-ptc-entrypoints.test.cjs` | test di entrypoint e limiti di ambito; non esteso a percorsi esterni non mediati |
| F05 prove di fase attuali | ICM e ricevute | `node --test tests/icm-stamp.test.cjs`; vedi registro F05 | test di freschezza; catena ICM integrata non certificata |
| F06 applicare solo candidato revisionato | isolamento e apply | `node --test tests/apply-binding.test.cjs` | test di binding; nessuna autorizzazione di produzione dimostrata |
| F07 budget e prenotazioni | budget/ledger | `node --test tests/budget.test.cjs tests/budget-model.test.cjs tests/budget-integration.test.cjs`; `formal/synthesis/inventario.md` | teoremi Lean del modello e test JS; raffinamento universale JS e limite provider non provati |
| F08 esito o sospensione | inflight e drain | `node --test tests/inflight.test.cjs tests/drain.test.cjs` | modello finito con ipotesi e test; progresso del runtime generale non dimostrato |
| F09 diniego storico conservato | composizione decisioni | `node --test tests/formal-f09-t01-brief-matrix.test.cjs tests/formal-contracts.test.cjs` | matrice/test circoscritti; non prova ogni ciclo con effetti |
| F10 continuazione con approvazione valida | autopilota | `node --test tests/autopilot-v2.test.cjs` | test delle transizioni; nessuna attestazione dell'operatore/host reale |
| F11 debito qualità conservato | light path e quality receipt | `node --test tests/light-path-settle.test.cjs tests/light-admission.test.cjs` | test su fixture; non certifica la qualità del risultato |
| T01 red-green e prova rossa corrente | criteria/proof | `node --test tests/formal-criteria.test.cjs tests/criteria-outcome.test.cjs`; `evidence/F00.01.04/test.log` | TLC finito, mutanti e test su dominio specifico; non prova automaticamente JS |
| T02 check e prova freschi | criteria/proof | `node --test tests/formal-criteria.test.cjs tests/criteria-red.test.cjs`; stesso log F00 | query Z3 e tabella/test delimitati; solver e ambiente devono essere disponibili |

I comandi che richiedono Z3/TLC/Lean necessitano degli strumenti e delle versioni dei rispettivi receipt; l'assenza del tool o un test saltato non costituisce un successo. Il registro storico contiene anche nomi T19 di rollback sostituiti dal blocco successivo: non assumere che quei nomi siano ancora riproducibili; usare le prove M08.03 sotto.

| Pilota / teorema | Componente responsabile proposto | Procedura e livello ottenuto |
|---|---|---|
| B01 soglia inclusiva e equivalenza | specifica/validatore budget | `evidence/F00.02.02/receipt.json`, `evidence/F00.03.01/risultato.md`, `node --test tests/synthesis-budget.test.cjs`: prove e test nel dominio dichiarato; non equivalenza generale JS/Lean né E2E |
| B02 aggiornamento o frame immutato | transizioni ledger | `formal/synthesis/inventario.md`, `node --test tests/budget.test.cjs`: test transizioni e modello; relazione universale modello–JS non dimostrata |
| B03 retry e conflitto digest | identità e ledger | `node --test tests/budget.test.cjs tests/budget-integration.test.cjs`; inventario `retry_idem`: teorema nel modello e test; relazione digest/identità e compattazione completa non dimostrate |
| B04 invariante o sospensione | budget e settlement | inventario `inv_from_empty`, `settle_within`; `node --test tests/budget.test.cjs tests/budget-model.test.cjs`: teoremi del modello e test finiti, senza raffinamento universale |
| B05 unknown e cancellazione provata | ledger e produttore dell'evidenza | `node --test tests/budget.test.cjs tests/budget-integration.test.cjs`; inventario: test di transizioni; affidabilità dell'evidenza host non attestata |
| B06 grant incompatibili | grant e coordinamento host | `node --test tests/grant-concurrency.test.cjs`; `docs/evidence/m07-04/README.md`: test e modello finito; concorrenza host completa non dimostrata |
| `inv_from_empty` | verifica formale budget | `formal/synthesis/inventario.md` e `node --test tests/budget.test.cjs`: teorema Lean sotto ipotesi del modello; legame JS scoperto |
| `admit_bound` | verifica formale budget | stesso inventario e test budget: teorema Lean sull'esito accepted; legame JS scoperto |
| `retry_idem` | contratto identità | stesso inventario e test budget: teorema Lean, test digest; identità modello/JS non dimostrata |
| `settle_within` | budget/settlement | stesso inventario e test budget: teorema Lean condizionato; campioni e provider esterni al modello |

## Frontiere fidate e azioni non mediate

Il kernel Lean, la semantica dei modelli, TLC e Z3, i compilatori, le dipendenze e il sistema operativo sono assunzioni della rispettiva prova; un UNSAT riguarda la formula e il dominio codificati. Identità e isolamento dell'host, policy e storage protetti, provenienza e freschezza dei dati, lock e filesystem, integrità della toolchain, custodia delle credenziali e la fedeltà delle misure richiedono controlli esterni. Un digest o certificato JSON non è di per sé autorità. Le fixture host simulate non sono attestazioni di un servizio produttivo.

Gli hook mediano solo le azioni che li attraversano: comandi eseguiti direttamente dall'utente o da processi esterni, modifiche al filesystem o Git fuori dal percorso controllato, accessi di amministratore/host, operazioni provider/rete non instradate e sostituzione di componenti o configurazione fuori dal confine protetto non diventano autorizzati o impediti dalla sola prova degli hook. La presente documentazione non dimostra l'enforcement di questi canali.

## Esclusioni e stato operativo

- **Windows:** installazione, sandbox, concorrenza e migrazione non verificate; non convertire rinvio o skip in pass.
- **ICM:** la chiusura locale e il percorso integrato richiesto restano pendenti; i risultati mirati non sostituiscono il gate.
- **Provider:** consumo/fattura, comportamento e misure effettive non sono provati; il budget è per il dominio del ledger.
- **Trasporto host e produzione:** test multi-UID/fixture non dimostrano l'integrazione del trasporto produttivo, il bootstrap host reale o una catena completa di autorizzazione e pubblicazione.
- **Rollback:** M08.03 rifiuta rollback e dry-run su tutti i manifest v2, inclusi Git legacy e progetti non Git; i test mirati provano il rifiuto prima delle scritture nei casi documentati. Mancano sospensione condivisa, snapshot coerente, verifica della compatibilità e avvio del kit precedente: nessun downgrade sicuro certificato. `evidence/M08.03.partial/guard-receipt.json` e `diagnostic.json` distinguono guard e vulnerabilità storica.
- **Installazione Linux:** `docs/evidence/m08-01/README.md` riporta installazione reale in progetto temporaneo e aggiornamento dal checkout `d75f0f5`, con policy host di fixture e moduli importati dal kit installato; 4 pass, 1 skip nella prova indicata. Non è un ciclo end-to-end con host reale, enforcement, provider o pubblicazione. Windows e bootstrap host reale non sono coperti.
- **F08.01 installato:** `evidence/F08.01.partial/LIMITI.md` e `merged-tests.log` registrano la prova Linux di `f80084f`, rieseguita dopo il merge e documentata in `cd6f13c`: 9 pass, 0 fail, 1 skip (bootstrap user namespace), inclusi test M08 e rollback. Generatore dal kit e traduzione indipendente con Z3 reale; il mutante `<` produce controesempio concreto consumed=0, reserved=0, quota=0, limit=0. Solver assente simulato: snapshot ricorsivo persistente invariato, non tracciamento completo delle syscall. Il serializer è un fixture ristretto, non un compilatore generale. Il rollback è bloccato; downgrade non eseguito. Windows rinviato.
- **Prestazioni:** `evidence/M08.02/README.md` registra percorsi con numero di solve diverso; p95 non confrontabili e nessun risparmio dimostrato.

## Evidenze CI e decisione

- [PR 92](https://github.com/manuel-albanesee/Caronte/pull/92), aperta in bozza, head `7b9c4dd08c271ec2ea3168337ac0028fbb331c0c` verificato tramite metadati GitHub: la descrizione riporta 16 pass / 12 fail nei flussi host.apply e dipendenti. È un riferimento remoto, non l’attestazione di questa base locale né una code review.
- PR 84, commit `e2bb88f`, run `53147365650`, job Ubuntu 22 `164578552079`: secondo CHECKPOINT, test multi-UID e ambito operazione host passati, ma job complessivo 4192 pass / 103 fail / 12 skip. Lint e Lean passati; trasporto produttivo non integrato. [Job](https://github.com/manuel-albanesee/Caronte/actions/runs/53147365650/job/164578552079).
- PR 88, commit `463f656f80f8f16515bb45774920cdbb786903b7`, run `53147115359`, job Lean `164577760877`: compilazione e controllo PureCore/Admission riusciti nel modello, come documentato da `evidence/F05.01.partial/LIMITI.md`; la suite formale complessiva della run secondo CHECKPOINT registra 4306 pass / 98 fail / 13 skip. [Job Lean](https://github.com/manuel-albanesee/Caronte/actions/runs/53147115359/job/164577760877). L'oggetto CI non era disponibile localmente per confronto indipendente.
- PR 89, commit `a3b6f298fc52527b6c6abc9d86289b60da915483`, run `53145551750`, job Lean `164572805756`: successo sul modello puro, riportato in `docs/evidence/m07-03/README.md`. [Job Lean](https://github.com/manuel-albanesee/Caronte/actions/runs/53145551750/job/164572805756).
- La suite combinata M08.03 annotata in `evidence/M08.03.partial/guard-receipt.json` registra 10 pass / 12 fail prima del quarto test mirato; i test mirati successivi sono 4/4 e 2/2. Nessuna suite completa verde è dichiarata.

Prova locale combinata sulla base `76686e4`: `combined-tests.log`, 23 pass / 0 fail / 0 skip con Z3 4.13.3 reale. Comprende sintesi installata, vettori e checker JS Lean, diagnosi rilascio/invalidation e F07; le prove del checker Lean usano risposte simulate, non compilano Lean. I provider restano indisponibili; i timeout/assenza solver sono casi simulati. Un primo tentativo (`combined-initial.log`) ha ottenuto 22 pass / 1 skip perché `F0703_Z3` non era impostata; la ripetizione ha configurato anche quella variabile. Nessuno di questi risultati prova una catena produttiva completa o ribalta il rifiuto.

```sh
CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated F0703_Z3=/workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin/z3 node --test tests/synthesis-installed.test.cjs tests/admission-lean.test.cjs tests/budget-lean.test.cjs tests/f0602-release-diagnostic.test.cjs tests/f0603-invalidation.test.cjs tests/f0701-paired.test.cjs tests/f0703-promotion.test.cjs
```

**Decisione locale: RIFIUTO dell'accettazione.** Mancano almeno F08.01.04, CI formale verde e le prove integrate richieste; restano aperte le esclusioni sopra. Rieseguire le procedure e raccogliere ricevute riferite alla revisione candidata dopo la chiusura delle dipendenze. Pubblicazione, deploy e revisione finale del codice sono azioni distinte e non sono autorizzate da questo verbale.
