# Disegno tecnico: autopilota e bench-kit, rev. 3

Questa è la versione completa e sostituisce le precedenti. Integra il vincolo sulla qualità del codice, i 7 rilievi del coordinatore e il vincolo sul subagent leggero per il benchmark.

**Risultato parziale sulle evidenze.**
- Letti per intero: `.claude/hooks/coordinator-stop.cjs` e `.claude/routing/icm.cjs`.
- Letti in parte: `policy.cjs`, `policy.json`, `install.cjs`, `delivery.cjs`, `file-context.cjs`, `telemetry.cjs`, `tools/ptc-bench/live-v3.cjs`, `tools/ub-quality/ub-quality.cjs`.
- Ciò che non ho visto nel codice è segnato «non verificato»; lo controllerà architetto-icm.

## Sintesi

- **Scelta.**
  - L'autopilota è un modulo chiamato dall'hook coordinator-stop già registrato. Si approva solo con un prompt che contiene esattamente il comando, ed è legato alla sessione e all'impronta del manifest.
  - Ogni fase che modifica codice si chiude solo con una ricevuta di qualità controllata dal suo verify: test, crapper, mutator e diff rivisto.
  - Il bench-kit confronta tre bracci che differiscono per una sola variabile alla volta. Calcoli e verdetto sono deterministici in `bench.cjs`; lo esegue un subagent Haiku.
- **Compromesso principale.**
  - Con Bash il modello può falsificare file di stato. Inoltre non è verificato che un prompt digitato si distingua da uno programmato. La difesa è controllare e fermarsi, non rendere impossibile l'abuso.
  - Con 8 lavori si rilevano solo differenze grandi (vedi la sezione Potenza).
- **Caso che invaliderebbe la scelta.** Uno di questi comportamenti di Claude Code, nessuno verificato:
  - limita i blocchi consecutivi dello Stop;
  - non chiama lo Stop dopo Esc;
  - consegna prompt programmati come prompt utente indistinguibili.
- **Test di accettazione più utile.** Una catena di 3 fasi, di cui una di codice. Con Stop simulati, il turno si riapre una volta per fase. Il sistema deve inoltre:
  - rifiutare l'approvazione se il comando è dentro un testo più lungo;
  - rifiutare un manifest la cui fase di codice non ha la ricevuta di qualità;
  - mettersi in attesa, senza contare uno stallo, se c'è una delega in background aperta;
  - fermarsi al secondo fallimento della stessa fase.

## 1. Autopilota (`.icm/autopilota/run.json`, runId `autopilota-001`)

### Evidenze
- coordinator-stop gestisce Stop e UserPromptSubmit (`.claude/hooks/coordinator-stop.cjs:14-18`). Gli hook sono registrati in `.claude/settings.routing.example.json:54-89`, lo Stop con timeout 30.
- `stopCheck` esce se `stop_hook_active` è vero (`.claude/routing/policy.cjs:483`). Blocca già al massimo una volta per baseline (`policy.cjs:488,508`).
- `status` restituisce `next` (`icm.cjs:112-120`). Una ricevuta fallita registra `status:'fail'` e `at` (`icm.cjs:166-167`).
- Campi di fase extra sono ammessi (`icm.cjs:26-36`) ed entrano nell'inputStamp (`icm.cjs:52`). Il timeout del verify arriva a 600000 ms (`icm.cjs:32`).
- I messaggi utente reali si filtrano escludendo `isMeta` e `sourceToolAssistantUUID` (`.claude/routing/file-context.cjs:72`).
- delivery rifiuta già i comandi di fase in background (`.claude/routing/delivery.cjs:372,433,472,478`).
- Il transcript espone i token, non gli USD (`telemetry.cjs:194-202`).
- ub-quality:
  - crapper e mutator coprono `.js .cjs .mjs .ts .tsx .jsx .py .rs .go .java` (`ub-quality.cjs:12`);
  - dryer non copre `.js/.cjs` (`:13`);
  - l'uso documentato è `--check | --plan | --run [--test-command] <file...>`, senza `--changed` (`:166-171`).

### File
- **Nuovi:**
  - `.claude/routing/autopilot.cjs`, con CLI `status | fingerprint <manifest> | off` e nessuna CLI di approvazione;
  - `.claude/routing/quality-receipt.cjs`, con i sottocomandi `review <dir-fase> <file...>` (salva lo sha256 del diff) e `check <dir-fase>` (è il verify);
  - `tests/autopilot.test.cjs` e `tests/quality-receipt.test.cjs`.
- **Da modificare:**
  - `tools/ub-quality/ub-quality.cjs`: aggiungere `--receipt <path>` a `--run`. Scrive un JSON con file e relativi sha256, comando di test, exit code di ogni tool, sha256 dei log, CRAP per funzione e mutanti sopravvissuti.
  - `coordinator-stop.cjs`: in UserPromptSubmit legge i comandi; in Stop chiama l'autopilota solo se `stopCheck` non ha già bloccato.
  - `policy.cjs:483`: togliere `|| event.stop_hook_active`. Il limite resta di un blocco per baseline.
  - `tests/coordinator-stop.test.cjs:39-48`.
  - Elenco dei file del kit in install: posizione non verificata (vedi `install.cjs:69`).
  - `doc/03-Esecuzione.md` e `CLAUDE.md`.
- **Senza modifiche:** settings e policy.

### Comandi e approvazione
- I comandi sono prompt dell'utente:
  - `autopilota approva <manifest> <impronta8>`
  - `autopilota stato`
  - `autopilota stop`
- **Il comando vale solo se è l'intero prompt.** Dopo il trim, deve corrispondere a `^autopilota (approva \S+ [0-9a-f]{8}|stato|stop)$`, su una sola riga. Testo incorporato, citazioni e notifiche avvolte in tag non corrispondono.
- **Doppia prova.**
  - Il campo `prompt` dell'evento UserPromptSubmit (nome del campo non verificato).
  - L'ultimo record utente del transcript: stringa identica, senza `isMeta` e senza `sourceToolAssistantUUID` (stesso criterio di `file-context.cjs:72`).
- **Non verificato:** se rapporti di subagent, messaggi tra sessioni o prompt programmati (ScheduleWakeup, cron) arrivino con marcatori distinguibili. È un **rischio residuo dichiarato**. Lo mitigano tre condizioni:
  - l'impronta8 deve coincidere con il manifest attuale;
  - manifest e contratti devono essere tracciati e puliti in Git (`git diff --quiet HEAD --`);
  - l'approvazione scade dopo 24 ore.

  Solo `stop` e `off` sono ammessi da qualunque fonte, perché spegnere è sempre sicuro.
- **Impronta.** sha256 dei byte del manifest (verify compreso), seguiti dai byte di ogni `contract` in ordine. Si ricalcola a ogni Stop: se diverge, l'autopilota passa a `off`. Nessun run vecchio riparte da solo.
- **Push, rilasci e cancellazioni** restano ai permessi e a GateGuard: l'autopilota non concede nulla.

### Stato
File `<session>-autopilot.json` accanto al `-tree.json` di `treeFile` (`policy.cjs:468-470`).

```json
{"session":"…","manifest":"…","fingerprint":"…","approvedAt":"…","expiresAt":"…","status":"on|waiting|paused|done|off","continuations":0,"maxContinuations":0,"tokenBase":0,"maxTokens":3000000,"attempts":{},"lastNext":null,"stalls":0}
```

### Qualità in ogni fase di codice (rilievo 6)
Non esiste più una fase di qualità separata.

- **Fase di codice.** Ha un output con estensione in `SUPPORTED` (`ub-quality.cjs:12`) oppure `"code": true`.
- **Controllo statico in approvazione.** Ogni fase di codice deve:
  - avere tra gli output `<dir>/output/quality.json` e `<dir>/output/review.json`;
  - avere come verify `node .claude/routing/quality-receipt.cjs check <dir>`.

  Altrimenti l'approvazione viene rifiutata con l'elenco delle fasi.
- **Cosa controlla `check`.** È deterministico e gira dentro `icm.cjs check`:
  1. esegue i test mirati registrati;
  2. verifica che crapper e mutator abbiano exit 0 su tutti i file di codice della fase, e dryer dove è supportato;
  3. verifica che lo sha256 dei log coincida e li rilegge;
  4. verifica CRAP < 10 sulle funzioni toccate;
  5. accetta mutanti sopravvissuti solo se sono 0 o se hanno un motivo di equivalenza;
  6. verifica che gli sha256 dei file nella ricevuta e il diff di `review.json` coincidano con i file correnti.
- **Esecuzione del mutator.** Lo lancia l'orchestratore con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. Il verify non lo rilancia.
- **Obsolescenza.** Se il codice cambia, la ricevuta decade (`icm.cjs:83`) e l'autopilota ripropone la fase.
- **Limite.** `review.json` prova che il diff è stato registrato, non che sia stato letto con attenzione.

### Deleghe in background (rilievo 2)
- **Prevenzione.** Il motivo del blocco impone la delega in primo piano, cioè Agent senza `run_in_background`.
- **Rilevamento.** A ogni Stop l'hook cerca, nel transcript dopo l'ultimo blocco, chiamate Agent o Task con `run_in_background: true` senza la relativa notifica di completamento. Controlla anche se esiste un lock `wx` di `icm.cjs check` (`icm.cjs:143-170`). In entrambi i casi:
  - lo stato diventa `waiting`;
  - il turno si chiude senza blocco;
  - nessuno stallo e nessuna continuazione vengono contati;
  - non parte una seconda delega.

  Lo Stop successivo, quando arriva la notifica, riprende. Non verificato: il nome del campo background per Agent e il formato della notifica. Se non è riconoscibile, il fallback è `paused` con il messaggio «delega aperta, riprendi con `autopilota approva`».

### Algoritmo dello Stop
1. Con `agent_id`: non fa nulla.
2. Se `stopCheck` dà un motivo, blocca con quello.
3. Senza stato attivo: il turno si chiude.
4. Controlla sessione, scadenza, impronta e Git. Se uno fallisce: `off`.
5. Delega aperta: `waiting`.
6. Esegue `status`. Se `next` è nullo: `done` e riepilogo.
7. Se `next` ha `human`: `paused` e mostra la domanda.
8. Ricevuta `fail` con un `at` nuovo: `attempts+1`. Con 2 o più: `paused`.
9. Stesso `next` senza una ricevuta nuova: `stalls+1`. Con 2 o più: `paused`.
10. Spesa: `continuations` deve restare entro 2 × fasi + 2 e i token dal transcript entro `maxTokens`. Se il transcript è illeggibile: `paused`.
11. Altrimenti blocca con questo motivo: «fase F (profile/class): gate; brief a sei sezioni con ICM_RUN/ICM_STAGE; delega in primo piano; se è una fase di codice, rileggi il diff, poi `quality-receipt review`, poi `ub-quality --run --receipt` con i test mirati, poi check; per push su main, rilasci o cancellazioni fermati e chiedi». Salva in modo atomico.

Un errore interno non blocca mai (`coordinator-stop.cjs:19`).

### Test
Nessuna sessione reale; fixture temporanee con `cpSync` e `dereference`.
- Approvazione:
  - assente: nessun blocco;
  - impronta errata: rifiutata;
  - comando dentro un testo o con righe extra: rifiutato;
  - record `isMeta` o `sourceToolAssistantUUID`: rifiutato;
  - sessione diversa: rifiutata.
- Impronta cambiata o manifest sporco: `off`.
- Catena di 3 fasi: 3 blocchi, poi `done`.
- `human`, 2 fallimenti, stallo, limite di token o continuazioni, transcript illeggibile: `paused`.
- Delega in background aperta: `waiting`, senza stallo e senza blocco.
- Fase di codice senza ricevute, o con un verify diverso: approvazione rifiutata.
- `check` fallisce se: mutator assente, CRAP ≥ 10, mutante senza motivo, log alterato, diff cambiato.
- coordinator-stop con `stop_hook_active`: un solo blocco per baseline.

## 2. Bench-kit (`.icm/bench-kit/run.json`, runId `bench-kit-001`)

### Bracci: una variabile per confronto (rilievo 3)
| Braccio | Installazione | Procedura |
|---|---|---|
| A | nessuna; `CLAUDE_CONFIG_DIR` temporaneo, `--strict-mcp-config` (`live-v3.cjs:81,246-251`) | Claude Code nativo |
| B | identica a C | **proporzionata al rischio** |
| C | `install.cjs --ecc-full` (`install.cjs:312`), policy distribuita | catena completa su ogni lavoro |

- **B e C differiscono solo per la procedura** e hanno entrambi ECC, perché il protocollo di CLAUDE.md vale in modalità ECC completo.
  - Il confronto **C contro A** misura «Caronte completo», cioè installazione, ECC e procedura insieme. Non permette di attribuire l'effetto all'ECC da solo: è una limitazione dichiarata. Misurare l'ECC separatamente è fuori perimetro.
- **Procedura di B.**
  - Lavoro piccolo (al massimo 2 file, nessuna API pubblica): un worker, un test mirato, lettura del diff, crapper e mutator sui file cambiati, senza catena ICM completa.
  - Lavoro grande: catena completa.
  - La classificazione è fissata in `tasks.cjs` e comunicata nel prompt. Non la decide il modello.
- **Come si realizza B.** Con l'overlay `tools/caronte-bench/arms/B/`, applicato da `bench.cjs` solo nel progetto temporaneo dopo l'installazione: un'appendice di CLAUDE.md e, se gli hook impongono ICM su ogni scrittura senza una regolazione (non verificato), copie patchate degli hook nel solo progetto temporaneo.
  - Il verify della fase controlla che il repository del kit resti invariato (`git diff --quiet`): la policy distribuita non si tocca.
- **Comune ai tre bracci:**
  - autopilota spento;
  - `--permission-mode acceptEdits`;
  - `--max-budget-usd 3` per sessione;
  - stesso prompt del lavoro;
  - stessi tool ub in `UB_TOOLS_DIR`, per B e C;
  - prerequisiti ECC, RTK e FSR, non verificati: se mancano, la fase va in BLOCCATO.

### Modelli
- **Sessioni misurate.** Coordinatore Sonnet 5.5 in tutti e tre i bracci, come in `live-v3.cjs:14`.
  - Motivo: è il modello di lavoro predefinito di Caronte. Opus costerebbe di più e non rappresenta l'uso tipico; Haiku come coordinatore non rappresenterebbe l'uso reale.
  - I subagent che B e C scelgono dai profili del kit (Haiku, Sonnet, Opus) fanno parte del trattamento e il loro costo entra nella misura.
- **Esecutore del benchmark.** implementazione-haiku, con Bash (vedi le fasi). È separato dalle sessioni misurate.
- **Revisione alla cieca.** Modello minimo: Sonnet 5.5. È un'ipotesi: Haiku è ritenuto insufficiente per il giudizio sulla qualità.
  - **Calibrazione prima della misura.** 8 coppie, ciascuna con una soluzione buona e una volutamente scadente (duplicazione, caso limite mancato, diff troppo ampio).
  - **Soglie.** Il revisore deve preferire la buona in almeno 7 coppie su 8. Sul test-retest di 8 diff, almeno l'80% deve avere |Δ| ≤ 1.
  - **Se le soglie falliscono:** si passa a Opus, con la calibrazione come evidenza per l'ESCALATION.
  - **Procedura.** Braccio anonimo, ordine casuale, nomi e commit ripuliti. Griglia 0-2 su: casi limite, leggibilità, assenza di duplicazione, test, minimalità del diff (totale 0-10). L'output JSON lo valida `review.cjs`.

### Lavori: tutti modificano codice esistente (rilievo 4)
Sono in TypeScript con sola sintassi cancellabile, perché è l'unico linguaggio JS coperto da crapper, dryer e mutator (`ub-quality.cjs:12-13`). Il type stripping su Node 22 non è verificato: si controlla nella fase 02.

| ID | Taglia | Lavoro | Dove la qualità può differire |
|---|---|---|---|
| T1 | media | nuova regola in un motore prezzi con 4 regole parzialmente duplicate | duplicazione oppure riuso |
| T2 | piccola | parsing delle date | DST e fine mese non dichiarati |
| T3 | media | `--json` in una CLI di 3 comandi | la formattazione è già duplicata |
| T4 | media | race in una coda asincrona | messaggio d'errore fuorviante |
| T5 | grande | rinomina di una chiave di configurazione su 4 moduli | retrocompatibilità |
| T6 | piccola | path traversal in un server statico | casi `%2e%2e` e `\` |
| T7 | grande | cache reimplementata in 3 servizi: unificare e aggiungere TTL | duplicazione e regressioni |
| T8 | grande | multivaluta in un modulo fatture con funzione CRAP > 30 | arrotondamenti e complessità |

Per ogni lavoro:
- oracolo nascosto e regressioni, fuori dal workspace;
- soluzione di riferimento;
- 5-8 mutanti di riferimento scritti a mano;
- verifica: oracolo rosso sulla partenza, verde sul riferimento, mutanti rossi;
- scarto della riga se il transcript mostra letture del percorso degli oracoli.

### Metriche
Uguali per i tre bracci, calcolate dopo la sessione su una copia.

| Metrica | Tipo |
|---|---|
| Oracolo nascosto, al primo colpo e dopo la ripresa; regressioni | indipendente |
| Qualità dei test aggiunti: quota di mutanti di riferimento uccisi | indipendente |
| Ampiezza del diff rispetto al riferimento; file fuori perimetro | indipendente |
| Revisione alla cieca | indipendente, salvo lo stile riconoscibile |
| ΔCRAP, Δdryer, mutanti sopravvissuti con il mutator sui file cambiati | favorevole per costruzione a B e C; si riporta ma non decide |
| Costo (`live-v3.cjs:287-291`), costo per successo, riprese (interventi), tempo | — |

### Costi e tetto coerenti (rilievo 5)
- **Ripetizioni e sessioni.** 8 lavori × 3 bracci × 2 ripetizioni = 48 sessioni, più 1 di riscaldamento. Al massimo 1 ripresa con messaggio fisso.
- **Stima per sessione.** Mia, non misurata: A 0,4-1,2 USD, B 0,6-2 USD, C 0,8-3 USD.

| Voce | Stima |
|---|---|
| Misura | 29-75 USD |
| Revisioni con calibrazione | 6-10 USD |
| Pilota: 2 lavori × 3 bracci | 5-10 USD |
| **Totale** | **40-95 USD** |

- **Tetto proposto: 10 USD per il pilota, 80 USD in tutto.**
- **Guardia.** `bench.cjs` non avvia una sessione se la spesa più 3 USD supera il residuo.
- **Ordine dei tagli**, basato sulla proiezione dopo il pilota:
  1. ripresa a 0, che conta come fallimento;
  2. una sola ripetizione per T2 e T6;
  3. revisione alla cieca su una sola ripetizione;
  4. sospensione e richiesta all'utente.

  La misura parte solo con l'approvazione esplicita dell'utente.

### Potenza (stima)
Le osservazioni appaiate sono 16 per coppia di bracci, ma solo circa 8 effettivamente indipendenti, per l'effetto del lavoro. Con potenza 80% e α 0,05 le differenze minime rilevabili sono circa:

| Metrica | Differenza minima rilevabile |
|---|---|
| Successo | 30-35 punti percentuali |
| Revisione alla cieca | 1,5 punti su 10 |
| Costo per successo | ±35-40% |
| Mutanti di riferimento | 20 punti percentuali |

Differenze più piccole danno «non dimostrato».

### Regola di decisione
È fissata in `protocol.json` prima della misura. Gli IC95 sono bootstrap appaiati per lavoro (API di metrics-v3 non verificata, `live-v3.cjs:464-466`).

1. **Veto di qualità.** Basta la stima puntuale, per prudenza. Il braccio perde se, sulle metriche indipendenti:
   - la correttezza dopo la ripresa scende di oltre 5 punti percentuali, oppure
   - aumenta qualche regressione, oppure
   - la revisione scende di 0,5 o più, oppure
   - la qualità dei test scende di 5 punti percentuali o più.

   Nessun risparmio compensa un peggioramento.
2. **Più costo per più qualità.** Un costo per successo fino a 2× è accettato se la revisione sale di almeno 1,5 con IC95 > 0, oppure i mutanti di riferimento uccisi salgono di almeno 20 punti percentuali con IC95 > 0, a correttezza non peggiore.
3. **Qualità pari.** Il braccio vince se la correttezza sale di almeno 30 punti percentuali, oppure il costo per successo scende di almeno il 35%, in entrambi i casi con IC95 che esclude 0.
4. **Altrimenti:** «non dimostrato». B contro C decide quale procedura raccomandare.

### Riuso di live-v3 e file
- **Da riusare** (export da aggiungere senza cambiare il comportamento, se mancano: non verificato):
  - `runProcess` e `spawnPlan` (`live-v3.cjs:220-236`);
  - `parseLiveStream` (134) e `usageFields` (287);
  - `setupProject` e `installEnv` (246-272);
  - budget e ripresa (587-645) e `atomicWrite` (319);
  - guardia via variabile d'ambiente (534) e stub (582).
- **Nuovi file in `tools/caronte-bench/`:**
  - `bench.cjs`: `plan | run --max-sessions N | status | check | report [--verify]`, guardia `CARONTE_BENCH_LIVE=1`, stub `CARONTE_BENCH_CLAUDE`;
  - `tasks.cjs`;
  - `quality.cjs`;
  - `review.cjs`;
  - `arms/B/`;
  - i test `tests/caronte-bench*.test.cjs`, che usano lo stub e nessuna sessione reale;
  - una sezione in `doc/14-Benchmark.md`.
- **Lotti riprendibili.** Ogni `run` esegue al massimo N sessioni (default 2) in primo piano, entro il timeout di Bash (non verificato, presunto 10 minuti). Salva lo stato in modo atomico, è idempotente e riparte dalla prima sessione mancante.

## 3. Fasi ICM

Profile e class vanno confermati con `node .claude/routing/policy.cjs`. Lo sviluppo è affidato a Sonnet 5.5 medium (implementazione-sonnet o ecc-tdd-guide).

### autopilota-001

| Fase | Profile | Dipende da | Output | Verify |
|---|---|---|---|---|
| `01_piano` | decisione-opus | — | piano JSON | script che controlla file esatti, test e criteri |
| `02_ricevuta` | implementazione-sonnet | 01 | `quality-receipt.cjs`, `--receipt` in ub-quality, test | `quality-receipt check` |
| `03_stopcheck` | ecc-tdd-guide | 02 | `policy.cjs:483`, test di coordinator-stop | `quality-receipt check` |
| `04_modulo` | implementazione-sonnet | 02 | `autopilot.cjs` e test | `quality-receipt check` |
| `05_hook` | implementazione-sonnet | 03, 04 | coordinator-stop, elenco del kit | `quality-receipt check` con `node --test tests/coordinator-stop.test.cjs tests/autopilot.test.cjs` |
| `06_doc` | implementazione-haiku | 05 | doc/03, CLAUDE.md | `node -e` che cerca «autopilota approva», «human», «quality.json» |

- **Fase 02, avvio da zero.** La sua ricevuta la produce l'orchestratore con il wrapper appena modificato.
- **Fase 06.** È esente dai tool di qualità: solo documentazione, senza logica.
- **Ogni fase di codice** ha tra gli output `quality.json` e `review.json`.

### bench-kit-001

| Fase | Profile | Dipende da | Output | Verify |
|---|---|---|---|---|
| `01_protocollo` | decisione-opus | — | `protocol.json` | script che conta 8 lavori, 3 bracci, metriche, regola, potenza e tetto |
| `02_lavori` | ecc-tdd-guide | 01 | `tasks.cjs` e test | `quality-receipt check` |
| `03_metriche` | implementazione-sonnet | 02 | `quality.cjs`, `review.cjs` e test | `quality-receipt check` |
| `04_runner` | implementazione-sonnet | 03 | `bench.cjs`, `arms/B/` e test con stub | `quality-receipt check` più kit invariato |
| `05_approvazione` | campo `human`: «Approvi pilota 10 USD e totale 80 USD?» | 04 | `budget.json` scritto dal comando dell'utente | tetto non oltre il protocollo, `approvedAt` presente |
| `06_pilota` | implementazione-haiku con Bash | 05 | `pilot.json` | `bench.cjs check --in pilot.json` |
| `07_misura` | implementazione-haiku con Bash | 06 | `results.json` | `bench.cjs check` |
| `08_report` | implementazione-haiku | 07 | `report.md`, `verdict.json` | `bench.cjs report --verify`, che ricalcola il verdetto |

Dettagli per fase:
- **02_lavori.** Verifica oracolo, mutanti di riferimento e type stripping su Node 22 e 24.
- **03_metriche.** Comprende la calibrazione del revisore.
- **06_pilota.** Include la calibrazione e la proiezione dei costi.
- **Fasi 06 e 07, compito di Haiku.**
  - Lancia `bench.cjs run --max-sessions 2` con il tetto approvato e controlla con `status`.
  - Ripete fino a completamento o blocco di budget; dopo un'interruzione riprende con lo stesso comando.
  - Restituisce la tabella di `status`.
  - Non modifica codice, lavori, oracoli o soglie e non interpreta i risultati.
  - Se il profilo esaurisce i turni, il coordinatore rilancia la stessa fase.
- **Fase 08.** Il verdetto lo calcola `bench.cjs`; Haiku impagina soltanto.

## 4. Rischi e punti non verificati

- **Hook Stop.** Non verificati: il limite dei blocchi consecutivi, il comportamento con Esc, la `session_id` alla ripresa, il campo `prompt` dell'evento, i marcatori dei prompt programmati o tra sessioni, il campo background di Agent e il formato della notifica. Il guasto porta a un fermo.
- **Falsificazione.** Stato, transcript, `quality.json` e `review.json` sono falsificabili con Bash.
- **Tempi.** Il timeout di 600 s del verify per i test mirati; il timeout di 30 s dello Stop con `status` su catene lunghe.
- **Benchmark.** Non verificati:
  - se gli hook permettono B senza patch;
  - export di live-v3 e API di metrics-v3;
  - argomenti di `install()` (`live-v3.cjs:241`);
  - type stripping su Node 22;
  - presenza di ECC, RTK, FSR e dei tool ub;
  - timeout di Bash e turni massimi del profilo Haiku.

  Rischi di misura:
  - stile riconoscibile e revisore unico;
  - bassa potenza statistica;
  - `total_cost_usd` è nominale con l'abbonamento.
- **Comportamento cambiato.** Senza `stop_hook_active`, il controllo di coordinator-stop parte anche quando altri plugin bloccano lo Stop. È voluto.
