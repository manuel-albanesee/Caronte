# 03_metrics - Caronte non lascia più la cartella .metrics/ nei progetti

Requisito approvato dall'utente, da intendere alla lettera: dopo `tools/ub-quality/ub-quality.cjs --run` la root del progetto non contiene `.metrics/` creata da Caronte.
- Se l'esecuzione viene interrotta, la cartella resta invisibile a Git e viene ripresa al giro successivo.
- I dati del mutator restano riusabili tramite `.caronte/.metrics`.
- Una `.metrics` dell'utente non si tocca mai.

Run `kit-difetti-001`, profilo `implementazione-sonnet`, classe `sviluppo`, metodo ub-mode (TDD, poi CRAP, poi mutator). I percorsi fuori dalla sezione Inputs sono relativi alla root del repository; i comandi partono dalla root.

## Inputs
- Da modificare: `../../../tools/ub-quality/ub-quality.cjs`. Funzioni da leggere: `cmdRun` (riga 401), `withCoverageDir` (334), `removeStaleCrap` (346), `runReceipt` (373), `preflight` (386), `defaultDeps` (86).
- Riferimento (sola lettura): `../../../tests/ub-quality.test.cjs` (fake tools, `receiptRun`, uso di `deps.root` e `deps.spawn`) e `../../../tests/mutants-ubq.test.cjs`. Non si modificano.
- Riferimento (sola lettura): `../../../.claude/routing/caronte-home.cjs`, solo `ensureCaronteDir` (righe 44-53), per il testo del `.gitignore`. Non si modifica.
- Riferimento (sola lettura): `../../../.claude/routing/quality-receipt.cjs`. Definisce il limite CRAP 10 e il controllo della ricevuta. Non si modifica.
- Da modificare: `../../../previous-files.json`, solo la lista `sidebarHashes["tools/ub-quality/ub-quality.cjs"]`.
- Da modificare: `../../../CHANGELOG.md`, una riga nella sezione `## Correzioni del kit`.
- Riferimento (sola lettura): `../../../tests/autopilot-install.test.cjs` (C1 richiede gli hash precedenti in `sidebarHashes`).

Non caricare: `tools/caronte-bench/`, `.icm/bench-kit/`, le fasi `01_correzioni` e `02_rimisura`, le cartelle `.state-*`.

## Fatti già verificati
- Solo `cmdRun` (`--run`, con e senza `--receipt`) porta a creare `.metrics`. crapper e mutator scrivono in `<root>/.metrics` (`crap.edn` o `crap/`, `mutate/*.edn`). Il mutator riusa `.metrics/mutate` per ripetere solo il necessario.
- `ensureCaronteDir` scrive `.caronte/.gitignore` con il testo esatto `# Dati locali di Caronte: non versionare.\n*\n`. Il `*` esclude anche il `.gitignore` stesso. `install.cjs` crea sempre `.caronte` (riga 260).
- Il repository Caronte non ha `.caronte`, ha già una `.metrics` senza marcatore e ignora `.metrics/` nel proprio `.gitignore`.
- Le esecuzioni possono essere interrotte a metà (si è visto `timeout 580`): il `finally` può non girare.
- I test esistenti che preparano `.metrics` prima dell'esecuzione (`staleCrap`, `staleCrapDir`) la creano senza marcatore, quindi rientrano nel caso «cartella dell'utente». I test che chiamano `buildReceipt` direttamente non passano da `cmdRun`.
- sha256 di `tools/ub-quality/ub-quality.cjs` a HEAD, prima della modifica: `7a95f68ff28d6f1ddec90c78de256d5c30b81f4721d9eea755293ee068b83c6b`. La lista oggi contiene solo `d1ad734f7e9d4c176be98b048c77d96bc9c3ee82a9d2bd356a6c9e6f63aceeb2`.

## Decisione
D1. Punto di aggancio. `withMetricsDir(root, fn, io)`, sul modello di `withCoverageDir`, avvolge in `cmdRun` entrambi i rami (con e senza `--receipt`), dopo `preflight` e `describePlan`.
- Se `preflight` fallisce non si tocca nulla.
- Ordine: `withMetricsDir` all'esterno, `withCoverageDir` resta all'interno di `runReceipt`.
- Un'eccezione lanciata da `fn` si propaga invariata dopo il `finally`.

D2. Proprietà. La cartella è nostra se, all'avvio, si verifica uno di questi due casi:
- `.metrics` contiene `.metrics/.gitignore` con un testo identico byte per byte a quello di `ensureCaronteDir`;
- `.metrics` era assente e l'abbiamo creata o ripresa noi.

La decisione si prende una volta all'avvio e si conserva in una variabile; alla fine non si rilegge. Se `.metrics` esiste senza marcatore valido (testo diverso, marcatore assente, oppure `.metrics` è un file) appartiene all'utente: non si crea, non si sposta, non si modifica e non si cancella nulla, né in `.metrics` né in `.caronte/.metrics`. È il comportamento di oggi, e `removeStaleCrap` continua a funzionare come oggi.

D3. Avvio, prima di qualsiasi tool:
- `.metrics` già marcata: è un residuo di un'esecuzione interrotta. Si riusa così com'è e ha la precedenza su un'eventuale `.caronte/.metrics`.
- `.metrics` assente e `.caronte/.metrics` presente: si riprende con `renameSync(.caronte/.metrics, .metrics)`, così il mutator resta incrementale. Se la rinomina fallisce si crea una `.metrics` vuota con `mkdirSync`; la copia in `.caronte` verrà sostituita alla fine.
- `.metrics` assente e nessuna cache: `mkdirSync`.
- In tutti i casi in cui la cartella è nostra si scrive subito il marcatore, se manca o è diverso. Da quel momento, anche se il processo viene terminato, `.metrics` resta invisibile a Git ed è riconoscibile come nostra.

D4. Fine, nel `finally`, solo se la cartella è nostra e `.metrics` esiste:
1. Se il marcatore manca o è diverso (un tool ha ripulito la cartella), lo si riscrive.
2. Se `.caronte/` esiste ed è una directory: `rmSync(.caronte/.metrics, { recursive: true, force: true })`, poi `renameSync(.metrics, .caronte/.metrics)`. La copia precedente viene sostituita e il giro successivo riparte da lì.
3. Se `.caronte/` non esiste (o non è una directory): `rmSync(.metrics, { recursive: true, force: true })`. `.caronte` non viene mai creata.
4. Se lo spostamento o l'eliminazione falliscono (per esempio EPERM o EBUSY su Windows):
   - si cattura l'errore;
   - se `.metrics` esiste ancora si riscrive il marcatore quando manca, così un'eliminazione parziale non lascia una cartella visibile;
   - si stampa con `out` una sola riga di avviso che contiene `.metrics` e il codice dell'errore.

   `.metrics` resta nella root con il marcatore e viene ripresa al giro successivo (caso «già marcata» di D3).

D5. Gli errori di preparazione, cioè rinomina all'avvio, `mkdirSync` e scrittura o lettura del marcatore, non cambiano mai l'esito: si cattura l'errore, una riga di avviso con `out`, e si prosegue. Codice di uscita, contenuto di `quality.json` e messaggi esistenti restano quelli dell'esecuzione senza guasti. La cartella dell'utente non genera avvisi.

D6. Windows:
- Prima di rinominare si rimuove la destinazione, perché `renameSync` su una directory esistente fallisce.
- Si rinomina solo all'interno della stessa root e si usa `path.join`.
- Niente shell e niente symlink.
- In `rmSync` è ammesso `maxRetries`.

D7. Per i test l'accesso al filesystem è iniettabile: `deps.fs`, con default `fs`. Lo usano solo le nuove funzioni (`existsSync`, `statSync`, `readFileSync`, `writeFileSync`, `mkdirSync`, `renameSync`, `rmSync`), quindi i test possono far fallire una singola chiamata senza toccare il resto. Esportare `withMetricsDir` è ammesso ma non obbligatorio: i criteri si verificano tramite `main`.

D8. Costanti locali in `ub-quality.cjs` per `.metrics`, `.caronte` e il testo del marcatore. Non si aggiunge un `require` di `caronte-home.cjs`: `ub-quality.cjs` è un asset extra installato e resta con le sole dipendenze attuali. La deriva del testo è coperta da M11.

D9. Ogni funzione nuova o toccata ha CRAP < 10. Funzioni piccole, una responsabilità ciascuna: proprietà, preparazione, marcatore, parcheggio, avviso.

Conseguenze accettate:
- Senza `.caronte` i dati del mutator non si conservano tra due esecuzioni. I progetti installati hanno `.caronte`, perché l'installazione la crea.
- Una `.metrics` senza marcatore, lasciata dalle versioni precedenti del kit, è indistinguibile da quella dell'utente e resta finché l'utente non la rimuove. Lo stesso vale per la `.metrics` già presente nel repository Caronte.

## Process
1. Se un input manca, fermati e dillo.
2. Prima i test (TDD). Scrivi `tests/ub-quality-metrics.test.cjs` con i casi M1-M12 e guardali fallire. Poi implementa in `ub-quality.cjs` il minimo che li fa passare, senza modificare altre funzioni oltre a `cmdRun`.
3. Requisiti dei test:
   - fixture solo in directory temporanee (`fs.mkdtempSync(os.tmpdir())`), copie con `cpSync` e `dereference: true` se servono;
   - modulo caricato con un percorso relativo a `__dirname`;
   - nessuna lettura di file reali del repository oltre a `caronte-home.cjs`. Devono funzionare con una root che contiene symlink, perché il mutator gira con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`;
   - i test con tool POSIX finti e con `git` reale si saltano su `win32` (come la riga 90 di `tests/ub-quality.test.cjs`).
4. In `previous-files.json` aggiungi in coda alla lista `sidebarHashes["tools/ub-quality/ub-quality.cjs"]` l'hash `7a95f68ff28d6f1ddec90c78de256d5c30b81f4721d9eea755293ee068b83c6b`. Nient'altro nel file.
5. In `CHANGELOG.md`, sezione `## Correzioni del kit`, aggiungi una sola riga. Deve dire che `ub-quality.cjs --run` non lascia più `.metrics/` nella root e la parcheggia in `.caronte/.metrics`, oppure la elimina se `.caronte` manca. Deve contenere il testo letterale `.caronte/.metrics`.
6. Esegui solo i test mirati: `node --test tests/ub-quality-metrics.test.cjs tests/ub-quality.test.cjs tests/mutants-ubq.test.cjs`. La suite completa e i tool di qualità li lancia l'orchestratore.
7. Scrivi l'handoff con il log di azioni e motivi (Keep a Log), i mutanti sopravvissuti noti e le eventuali equivalenze motivate.

## Criteri di accettazione
Salvo M9, i test passano da `main(argv, env, out, deps)` con `deps.root` temporaneo e `deps.spawn` finto, che scrive `.metrics/crap.edn` e `.metrics/mutate/*.edn` come in `receiptRun`. «Senza `--receipt`» e «con `--receipt`» si intendono entrambi, salvo dove indicato.
- M1, root pulita senza `.caronte`:
  - partendo senza `.metrics`, dopo `--run` la root non contiene `.metrics`;
  - `.caronte` non è stata creata;
  - il codice di uscita è quello dei tool e, con `--receipt`, `quality.json` contiene i dati scritti dai tool.
- M2, root pulita con `.caronte`:
  - dopo `--run` la root non contiene `.metrics`;
  - `.caronte/.metrics` contiene i dati dei tool e `.caronte/.metrics/.gitignore` con il testo esatto;
  - gli altri file di `.caronte` (nomi e byte) sono identici a prima.
- M3, residuo pulito anche in caso di interruzione: alla prima chiamata, lo `spawn` finto verifica che `.metrics/.gitignore` esista già con il testo esatto. Simula così un processo terminato in quel momento.
- M4, riuso tra due esecuzioni tramite `.caronte/.metrics`:
  - la prima esecuzione scrive `.metrics/mutate/a.edn`;
  - dopo la prima esecuzione la root non contiene `.metrics` e `.caronte/.metrics/mutate/a.edn` esiste;
  - nella seconda esecuzione, sulla stessa root, lo `spawn` del mutator trova `.metrics/mutate/a.edn` con il contenuto originale;
  - dopo la seconda esecuzione la root di nuovo non contiene `.metrics`.
- M5, residuo di un'esecuzione interrotta:
  - all'avvio esiste una `.metrics` già marcata che contiene `mutate/x.edn`, e insieme una `.caronte/.metrics` più vecchia con `mutate/old.edn`;
  - lo `spawn` del mutator trova `x.edn`;
  - alla fine la root non contiene `.metrics`, `.caronte/.metrics/mutate/x.edn` esiste e `old.edn` non esiste più (sostituzione).
- M6, cartella dell'utente:
  - casi: `.metrics` senza `.gitignore`, `.metrics` con un `.gitignore` di testo diverso, `.metrics` come file, ciascuno con e senza `.caronte`;
  - con tool finti che non scrivono nulla e senza `--receipt`, l'elenco dei nomi e i byte sotto `.metrics` (o del file) sono identici prima e dopo;
  - `.metrics` resta nella root, non viene scritto nessun marcatore e `.caronte/.metrics` non viene creata;
  - se `.caronte/.metrics` esisteva, è identica a prima.
- M7, eccezione nel tool:
  - `spawn` lancia `new Error('boom')` e `main` rilancia la stessa eccezione (`assert.throws(..., /boom/)`);
  - dopo, la root non contiene `.metrics`: con `.caronte` la cartella è in `.caronte/.metrics`, senza `.caronte` è stata eliminata.
- M8, spostamento o eliminazione falliti:
  - `deps.fs` iniettato fa fallire `renameSync` alla fine, una volta con `code: 'EPERM'` e una con `code: 'EBUSY'` (caso con `.caronte`), e `rmSync` su `.metrics` (caso senza `.caronte`);
  - in ciascun caso `.metrics` resta con il marcatore dal testo esatto e con i dati dei tool;
  - il codice di uscita è identico a quello della stessa esecuzione senza guasto: 0 con tool riusciti, e il codice peggiore con un tool che esce 3;
  - con `--receipt`, `quality.json` è identica a quella del caso senza guasto, a meno dei campi temporali;
  - `out` riceve una sola riga di avviso in più, che contiene `.metrics`;
  - un'esecuzione successiva senza guasti riprende quella `.metrics` e la root torna a non contenerla.
- M9, Git pulito, test reale:
  - repository temporaneo con `git init` e un commit iniziale (`git -c user.email=t@t -c user.name=t commit`);
  - tool POSIX finti (`#!/bin/sh`) che scrivono `.metrics/crap.edn` e `.metrics/mutate/a.edn`, `spawn` reale, `--run` senza `--receipt`;
  - `git status --porcelain --untracked-files=all` è vuoto se letto dall'interno di un tool finto dopo che ha scritto i suoi file (interruzione simulata);
  - è vuoto anche dopo l'esecuzione, e la root non contiene `.metrics`;
  - il caso va ripetuto con e senza `.caronte`; per il caso con `.caronte`, la si crea con `.caronte/.gitignore` contenente il testo di `ensureCaronteDir` prima del commit iniziale.
- M10, errore di preparazione:
  - `deps.fs` iniettato fa fallire, in casi separati, `writeFileSync` del marcatore, `mkdirSync` e `renameSync` di ripresa da `.caronte/.metrics` (`code: 'EPERM'`);
  - il codice di uscita e `quality.json` sono quelli del caso senza guasto;
  - nel caso della ripresa fallita i tool girano su una `.metrics` vuota e alla fine la root non contiene `.metrics`.
- M11, nessuna deriva del testo: un test chiama `ensureCaronteDir` su una root temporanea e confronta `.caronte/.gitignore` con il marcatore scritto da `--run` (letto da dentro lo `spawn` finto). Devono essere identici byte per byte.
- M12, con tool mancanti (`preflight` fallito):
  - `--run` esce 1;
  - `.metrics` non viene creata;
  - `.caronte/.metrics`, se c'era, resta identica e non viene spostata.
- M13, comportamento invariato: `tests/ub-quality.test.cjs` e `tests/mutants-ubq.test.cjs` passano senza alcuna modifica (diff vuoto su quei file).
- M14, qualità:
  - ogni funzione nuova o modificata di `ub-quality.cjs` ha CRAP < 10;
  - nessun mutante sopravvissuto nelle forme toccate, salvo equivalenze motivate nell'handoff e registrate con `--equivalent` nella revisione;
  - la fase si chiude con una `quality-receipt` valida.
- M15, file di contorno:
  - `previous-files.json` contiene l'hash di HEAD nella lista di `ub-quality.cjs`, e A12 di `01_correzioni` resta valido;
  - `CHANGELOG.md` contiene `.caronte/.metrics`.

## Ricevuta di qualità (valutazione)
Le funzioni toccate sono `cmdRun` più alcune funzioni nuove e piccole, in un file `.cjs` supportato da crapper e mutator, coperte dai test mirati in-process: la ricevuta è possibile ed è obbligatoria. La producono l'orchestratore, dopo la revisione del diff, e il `verify` la controlla.
1. Ricevuta di qualità:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/kit-difetti/03_metrics --test-command "node --test tests/ub-quality-metrics.test.cjs tests/ub-quality.test.cjs tests/mutants-ubq.test.cjs" tools/ub-quality/ub-quality.cjs tests/ub-quality-metrics.test.cjs
   ```
2. Revisione: `node .claude/routing/quality-receipt.cjs review .icm/kit-difetti/03_metrics --base <baseline della consegna>`, più gli eventuali `--equivalent <id>:<motivo>`.

Nel repository Caronte la `.metrics` esistente non ha marcatore: resta intatta e funziona come oggi (D2), quindi la ricevuta legge i dati dal solito posto.

## Casi negativi
- Non toccare mai una `.metrics` senza marcatore valido.
- Non creare `.caronte`. Non spostare nulla fuori dalla root.
- Non cambiare i codici di uscita, il formato o il contenuto di `quality.json`, i messaggi esistenti o `parseRunArgs`.
- Non modificare `--check` e `--plan`.

## Esclusioni
Fuori perimetro:
- `.claude/routing/quality-receipt.cjs`, `.claude/routing/caronte-home.cjs`, `install.cjs`;
- `tools/caronte-bench/`, `.icm/bench-kit/`, policy, `main`, release;
- i test esistenti;
- le fasi 01 e 02.

## Outputs
- `tools/ub-quality/ub-quality.cjs`
- `tests/ub-quality-metrics.test.cjs` (nuovo)
- `previous-files.json`
- `CHANGELOG.md`
- `output/quality.json` e `output/review.json` (dell'orchestratore)
- `output/kit-difetti-001/handoff.md`

## Check
Il `verify` del manifest esegue in sequenza, e fallisce se uno qualsiasi fallisce:
1. `node --test tests/ub-quality-metrics.test.cjs tests/ub-quality.test.cjs tests/mutants-ubq.test.cjs tests/kit-extra-assets.test.cjs tests/autopilot-install.test.cjs tests/quality-receipt.test.cjs`
2. Controlli su file:
   - l'hash di HEAD è in `previous-files.json`;
   - `CHANGELOG.md` contiene `.caronte/.metrics`;
   - l'handoff non è vuoto.
3. `node .claude/routing/quality-receipt.cjs check .icm/kit-difetti/03_metrics --tests tests/ub-quality-metrics.test.cjs tests/ub-quality.test.cjs tests/mutants-ubq.test.cjs`
