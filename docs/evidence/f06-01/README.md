# F06.01 — preparazione diagnostica, non attestata

Base `39eb7bc`; F05.03 e l'ingresso integrato sono pendenti. Il modulo nuovo non è collegato al gate, non sostituisce `.claude/routing/formal/synthesis/evidence.cjs` e non cambia i criteri esistenti. F06.01 non è chiusa.

## F06.01.01

`formal/synthesis/evidence.cjs` costruisce un report v1 diagnostico con SHA-256 dei contenuti di sorgente, test, build, specifica, obbligo, soluzione, policy, toolchain, limiti e dipendenze. Ogni categoria è rappresentata da un file indicato dal chiamante; la completezza dell'inventario non è attestata. Per più file occorrono manifest affidabili che ne coprano il contenuto. Nessuna impronta dimostra la validità della prova.

## F06.01.02

Sono distinti `rechecked-proof`, `solver-result`, `bounded-check`, `test`, `refuted`, `inconclusive`. Sono etichette diagnostiche fornite dal chiamante, non attestazioni che il controllo sia realmente avvenuto; non concedono alcuna autorità.

## F06.01.03

Il percorso dell'artefatto è relativo e limitato tramite realpath alla directory passata; il file è hashato. La directory non è verificata come non modificabile dal candidato, né è accertata l'identità di chi scrive report e artefatti. La funzione `authoritativeCheck` nega sempre con `FV_EVIDENCE_HOST_UNAVAILABLE`: nessun host o confine di fiducia è simulato. Il confronto diagnostico non è sicuro contro modifiche concorrenti o sostituzioni di path ed è inutilizzabile come autorizzazione. Servono storage protetto, attestazione host e letture vincolate al momento dell'effetto.

## F06.01.04

`compare` ricalcola dai file correnti scelti dal chiamante, non dai digest del report; i test modificano separatamente tutte le categorie e l'artefatto. Questo è indipendente dai digest salvati ma non dal chiamante o dall'ambiente: non equivale ai controlli autorevoli T01/T02 e non è collegato a essi. Il test locale mirato `node --test tests/evidence-v1.test.cjs tests/synthesis-evidence.test.cjs` passa 4/4 senza skip. Nel controllo allargato registrato in `tests.log`, 89 test: 58 passati, 28 falliti, 3 saltati. I 28 fallimenti elencati nel log sono dovuti al confine host `FV_WRITE_HOST_UNTRUSTED` nei test criteria-outcome; nessun successo integrato è dichiarato. Occorre ripetere su host autorizzato, verificare gli strumenti reali e collegare in modo non aggirabile criteri e prove prima della chiusura.

SHA-256:

```text
8c004b361f2bbc6da69da6920582f8773c12e102711fbf81c93ad8928ffc00c9  formal/synthesis/evidence.cjs
e66d12b04feef204dbc5437ce3a34dd4d768394ed107bf2b46c645b0fb166d60  tests/evidence-v1.test.cjs
1d49b4d3002e0679618b50d1d59a1f9a46112753dbfdc01bb2e87a50b1f6f367  .claude/routing/formal/synthesis/evidence.cjs
a18de85cefe02efe7c62d891278cb2eb83097e371397be78c3f1ac68f9135156  formal/criteria/properties.json

```

## Aggiornamento preparazione host

Dopo il merge locale di `9d3bd94` (merge `3eb6863`), `inspectHostEvidence` legge solo dal percorso fisso `/etc/caronte/formal/evidence/contract.json`: il contratto amministrativo indica radice e inventario dei file correnti e percorso del report. Codice di controllo, helper, catena directory, contratto, report e artefatto devono superare il controllo `trustedHostPath` esistente (POSIX, UID effettivo non root, proprietario root, nessun link simbolico nella catena e nessuna scrittura gruppo/altri). L'inventario non è preso dal report né da un argomento del chiamante. Il controllo è un prototipo scollegato dai percorsi produttivi e non crea l'area o l'attestazione.

Il controllo nega `FV_EVIDENCE_HOST_UNAVAILABLE` se manca il confine protetto, `FV_EVIDENCE_INVALID` se il contratto o i percorsi sono invalidi, `FV_EVIDENCE_STALE` su impronte divergenti, e `FV_EVIDENCE_NOT_RECHECKED` quando i contenuti coincidono ma nessun verificatore indipendente ha ricontrollato la prova. Tutti negano l'autorizzazione. L'input può cambiare durante la lettura, la completezza dell'inventario dipende dal contratto host e non esiste ancora un binding atomico all'effetto: nessuna condizione consente il rilascio. Nessun verificatore è stato eseguito né simulato.

Test `node --test tests/evidence-v1.test.cjs tests/synthesis-evidence.test.cjs`: 7 passati, 0 falliti, 0 saltati (`host-tests.log`), UID effettivo 1000. Il processo ha effettivamente ricevuto errore di permesso creando un file in `/etc`; un link simbolico temporaneo è stato rifiutato dal controllo esistente. Non è stato creato un host root-owned né verificato il ramo positivo del contratto protetto: i codici successivi all'ingresso host attendono un ambiente di integrazione reale. Restano necessari broker separato, inventario completo affidabile, controllo antirace, verifica reale della prova e collegamento ai criteri. F06.01 resta aperta.

Impronte aggiornate (sostituiscono quelle precedenti per i file modificati):

```text
88153e427ddb83a59620200d242a9b3146bf4246c9e2fc3228ec5821fdc3c32e  formal/synthesis/evidence.cjs
7c76a572060799f7d727589ff21180bb22f8d1d566ce710b29330554a2d3fcba  tests/evidence-v1.test.cjs
9312ecece46953c3b317d0f9c12512206e2333864cfcc189490c0f6a03e0a6ce  .claude/routing/formal/effects.cjs

```

## Ricontrollo Z3 sperimentale B01

Il verificatore separato accetta soltanto la specifica canonica predefinita e l'obbligo `B01.threshold`: confronta, tramite Z3 reale, la soglia inclusiva con un candidato limitato agli operatori `le` e `lt`. Il controllo positivo dà UNSAT (equivalenza nel dominio modellato), la mutazione stretta dà SAT. Il modello copre esclusivamente interi naturali limitati individualmente e la formula aritmetica; non verifica sospensione, esecuzione JavaScript o equivalenza al programma di produzione. Non accetta formule SMT arbitrarie. Il resolver controlla l'hash del solver nel manifest.

Il percorso host fisso ricontrolla inventario, manifest, binario e artefatto e restituisce soltanto un esito diagnostico con `allowed: false`. Il test locale `evidence/F06.01.partial/z3-tests.log`, con `CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated`, registra 9 pass, 0 fallimenti e 1 skip: Docker non è installato. Il test indipendente del solver è passato; la fixture di storage protetto con UID distinti e solver reale è prevista in CI Linux e fallisce se Docker manca, ma non è stata eseguita qui. Restano aperti inventario completo, antirace e binding atomico, provenienza e semantica del candidato, integrazione e prerequisiti host. Nessun gate o rilascio è abilitato; F06.01 resta parziale.

## Esito CI delimitato

Il [job Ubuntu 24 della run 53233155258](https://github.com/manuel-albanesee/Caronte/actions/runs/53233155258/job/164850706300), PR 90, head `9d760f12470b9ab5ae3ea49c3a4e7adbdc1b1965`, riporta PASS sia per il test Z3 indipendente B01 sia per la fixture Docker con identità separate (`evidence/F06.01.partial/ci-9d760f1.log`). I cinque file principali di test, fixture e verificatore sono stati confrontati byte per byte con tale head e coincidono con questo checkout. La suite completa del job riporta 4325 pass, 98 fail e 13 skip su 4436 test: il successo di questi due test non equivale al successo del job.

La fixture crea in container storage, codice e toolchain protetti preparati da UID 0; UID 1000 non può scrivere o rinominare l'artefatto. Il test richiede esiti positivi diagnostici per la formula booleana e per la soglia B01 inclusiva con Z3 reale, rifiuto della soglia mutante, rifiuto per impronte modificate e artefatto sostituito. Gli esiti mantengono `allowed: false`. Questa è evidenza positiva per quei casi e quel confine effimero, non per un host produttivo o per tutti i possibili attacchi. Le prove locali indicate sopra restano storicamente corrette: Docker era assente localmente; il risultato positivo è quello CI.

La verifica copre solo un frammento aritmetico e il candidato vincolato, non equivalenza al programma JavaScript, sospensione o provenienza del codice. Inventario completo, broker, antirace, binding atomico all'effetto e integrazione con i criteri restano aperti. F06.01 e i singoli task restano parziali; nessun gate o rilascio è abilitato.
