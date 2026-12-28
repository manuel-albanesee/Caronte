# Changelog

## `caronte install-project --verify`: Java e maiuscole del percorso

- Java è letto nel posto giusto: con Java 11 o superiore il riepilogo non segnala più `java: "missing"`.
- Su Windows `C:\git\TEST` e `C:\git\test` valgono come la stessa cartella, quindi `--verify` non vede cambiamenti fantasma.
- Chi ha installato con una grafia diversa da quella su disco vede una volta i file da cambiare e rilancia `caronte install-project`.

## La nota su `INPUT_FILES` propone un percorso che il controllo accetta

- La nota ripeteva il percorso assoluto scritto nel brief, che il controllo poi rifiutava. Ora propone il percorso relativo alla radice del progetto, per esempio `INPUT_FILES: ["prova.py"]`.
- Se il file citato non esiste o è fuori dal progetto, la nota non compare.
- Quando manca la classe, la nota sul modello dice subito quale `model` passare, raggruppando le classi: per esempio sonnet per revisione e sviluppo, haiku per ricerca.
- Nessun controllo cambia.

## Solo Headroom, senza RTK

- RTK non è più un componente di Caronte. L'output degli strumenti lo comprime il proxy di Headroom. Motivo: un hook RTK autonomo nei settings utente fermava `caronte install-project` («Sequenza GateGuard → RTK impossibile»).
- Headroom ha reso RTK facoltativo nella 0.33.0 e l'ha tolto nella 0.34.0. Il kit installa Headroom 0.46.0 se manca e usa quello già presente (PATH, uv, pip).
- Installazione e `caronte update` tolgono l'hook RTK autonomo dai settings utente e di progetto, con una copia `.bak` accanto a quelli utente. Un hook che fa anche altro resta ed è segnalato. Il binario RTK non viene disinstallato.
- L'hook di Caronte su Bash esegue solo GateGuard (`.claude/hooks/gateguard-rtk.cjs`, nome tenuto per compatibilità). `--rtk-path` dà errore. Le regole di permesso passano da 20 a 9. Il riepilogo JSON ha `gateGuard` e `rtkHooks` al posto di `rtk`.
- `caronte update` e `caronte start` aggiornano il runtime Headroom del progetto e un Headroom esterno installato con uv o con pip, senza cambiare major. Con pipx o conda mostrano la versione disponibile; se l'aggiornamento fallisce stampano il comando da lanciare a mano.
- Decisione: `docs/decisioni/headroom-senza-rtk.md`.

## Il primo diniego del brief mostra come scrivere `INPUT_FILES`

- Se il brief è negato, `INPUT_FILES` manca e `INPUT` cita un file, il diniego aggiunge una nota: «Se indichi i file, usa INPUT_FILES: ["prova.py"] a inizio riga». L'esempio usa il primo file citato.
- La nota è solo informativa: `INPUT_FILES` resta facoltativo e nessun controllo cambia.
- Limite: non sono riconosciuti i nomi senza estensione, o con un'estensione maiuscola, di una sola lettera o di più di cinque caratteri.

## `caronte start` e l'hook RTK di Headroom

- Headroom fino alla 0.33.0 eseguiva `rtk init --global` a ogni avvio e riscriveva l'hook RTK autonomo `rtk hook claude` in `~/.claude/settings.json`, che bloccava `caronte install-project`.
- Ora `caronte start` aggiunge `--no-rtk` a `headroom wrap claude` quando l'aiuto di Headroom lo elenca. Le versioni dalla 0.34.0 non lo elencano e non cambiano.
- Se l'utente ha già scelto con `--no-context-tool`, `--no-rtk`, `--context-tool` o `HEADROOM_CONTEXT_TOOL`, la scelta resta.
- Se l'aiuto non risponde, l'avvio continua.
- Limite: un hook già scritto non viene tolto, `headroom wrap claude` lanciato senza Caronte non è protetto, e ogni avvio lancia Headroom una volta in più (circa 0,3 s misurati su Linux).

## Un solo diniego con tutti i requisiti mancanti del brief

- Un brief negato riceve un solo diniego. Il diniego si apre con il primo errore e aggiunge «Correggi insieme anche» con gli altri requisiti mancanti, per esempio `ECC_QUERY`, `INPUT_FILES` e `ROUTING`.
- `INPUT_FILES` che non è JSON ora ha un messaggio comprensibile, che lo nomina.
- Quando manca la classe, una nota indica per quali classi serve passare anche `model`.
- Nessun controllo è allentato. La telemetria registra ancora un solo motivo.
- Limite: l'obbligo di una fase ICM per scrivere e lo stop dopo due correzioni fallite sono ancora segnalati da soli. Con una fase ICM errata, i problemi di `ROUTING` e di modello compaiono dopo averla corretta.

## Giro completo finale della Software Factory

- Misurati i 24 file della Software Factory rimasti fuori dal giro formale: 2194 mutanti, 2178 uccisi dai test esistenti, 4 da tre test nuovi (`rules.cjs`, `lint-backlog.cjs`, `lint.cjs`) e 12 equivalenti motivati. Crapper al massimo 9.
- Tolte dieci funzioni di aiuto copiate in sei file di test, ora si usano `put` e `tmpDir` di `tests/helpers/lint-fixture.cjs`. Le coppie viste da Dryer in quei file passano da 17 a 0.
- `put` accetta un testo assente e scrive un file vuoto.
- Il dettaglio per file è in `docs/confronto-formale.md`, sezione «Giro completo finale». Il codice di produzione non è cambiato.

## Regole di conferma e hook RTK autonomi

- Le 8 regole ask con asterisco interno usavano il suffisso `:*`. Claude Code 2.1.358 lo tratta come testo letterale, quindi il comando `apply` di `delivery.cjs` partiva senza conferma se un'altra regola lo consentiva. Ora la forma è `apply*`.
- Installazione e aggiornamento tolgono da `.claude/settings.local.json` solo le 8 regole vecchie del kit. Le regole dell'utente restano.
- Il messaggio di conflitto RTK nomina ogni file che contiene un hook RTK autonomo, per esempio `.claude/settings.json` e `.claude/settings.local.json`.
- Viene riconosciuto anche l'hook che lancia rtk tramite una variabile, se il comando cita rtk.
- Limite: una variabile che non cita rtk, come `"$RTK_BIN" hook claude`, non è riconosciuta.
- Limiti: le regole `PowerShell` hanno la stessa forma e seguono la documentazione, ma non sono state provate. L'avviso di avvio di `sync-dependencies` non nomina ancora il file.

## Requisiti con versione

- Un requisito è un file Markdown in `docs/requisiti/` con criteri a riga singola e una sezione `## Accettazioni`. Ogni accettazione porta il digest del testo del criterio: se il testo cambia, il criterio torna da rivalutare.
- Il piano può avere `requirement`; Caronte salva `requirementRef` e rifiuta criteri assenti o ritirati.
- Comandi nuovi: `requirements.cjs status [file...]` e `requirements.cjs accept <REVIEW_ID>`. `accept` non scrive: stampa le righe da incollare, e le incolla una delega.
- Limite: l'accettazione non è firmata. Rileva l'incoerenza, non la frode.
- Primo requisito: `docs/requisiti/criteri-legati-ai-test.md`.
- La CI esegue anche la suite formale `formal/suites/requirements.json` (modello `RequirementAcceptance`).

## Criteri di accettazione legati a test

- Un criterio può nominare i suoi test (`tests`, `expect`) oppure dichiarare `untestable` con il motivo. Senza nessuno dei due resta come prima.
- `check` esegue una volta i test legati su una copia del progetto con i file del piano com'erano all'inizio. Il risultato sta in `red.json`.
- `review` calcola lo stato dei criteri legati: `blocked` se uno non è soddisfatto, `proven-pending-coordinator-review` se tutti sono provati. Il resoconto del worker resta come `workerClaim`.
- Limite: con pip -e o workspace npm la copia può caricare il codice attuale. Con `red-green` il criterio risulta non soddisfatto, mai accettato per errore; con `green-green` la prova alla baseline non è affidabile in quei progetti.
- La CI esegue anche la suite formale `formal/suites/criteria.json`.

## Non rilasciato: qualità per Java

- La ricevuta di qualità accetta i test Maven (`--test-command "mvn test <file src/test/java/...>"`, tradotto nel comando Maven vero con `-Dtest` e con il wrapper `mvnw` se c'è) con copertura JaCoCo 0.8.12, crapper, dryer e mutator. Maven lavora offline: le dipendenze devono essere già in `~/.m2`. Il `pom.xml` non cambia. Il percorso leggero ammette i `.java` di un solo modulo; `pom.xml`, `.mvn` e più moduli passano dalla catena ICM.
- Analisi statica con SpotBugs 4.10.5, da `node tools/static-analysis/lint-tools.cjs install spotbugs`. Legge le classi compilate, quindi serve `mvn -B -o test-compile`. Elenchi separati `spotbugs-baseline.json` e `spotbugs-exceptions.json`; blocca solo i problemi nuovi. Nella ricevuta compaiono `lintJava` e `java`.
- Corretto: un nome di classe inesistente in `-Dtest` dava un verde falso, perché Maven esce con 0 e lascia i report vecchi. Ora si pretende un report Surefire nuovo.
- Corretto: Dryer non accettava i file `.java` (difetto trovato solo dalla prova vera).
- Limite: il mutator è più lento (circa 5 secondi per mutante) e usa al massimo 2 worker. Vale solo Maven, non Gradle.
- La CI esegue la suite formale `java-quality` e il lavoro `test` installa Java 21 (Temurin), le dipendenze Maven e SpotBugs.

## Non rilasciato: qualità per Python

- La ricevuta di qualità accetta i test pytest (`python -m pytest -p no:cacheprovider <file>`) con copertura, crapper, dryer e mutator. Pytest e coverage sono dipendenze del progetto; Caronte non li installa e usa `.venv` o `venv` se c'è. Il percorso leggero ammette pytest e `.py`.
- Analisi statica con Ruff 0.16.9, da `node tools/static-analysis/lint-tools.cjs install ruff`. Elenchi separati `ruff-baseline.json` e `ruff-exceptions.json`; blocca solo i problemi nuovi. Nella ricevuta compaiono `lintPython` e `python`.
- Corretto: l'installatore di ESLint e quello di Ruff non tolgono più la cartella finale se un altro installatore l'ha già completata (difetto trovato dal modello TLA+).
- Limite: un test che aggiunge a `sys.path` un percorso con `Path(__file__).resolve()` dà sopravvissuti falsi nel mutator.
- La CI esegue la suite formale `py-quality` e il lavoro `lint` controlla anche i file `.py`.

## Misura del riuso: con la ricerca meno copie di codice

- Tre lavori piccoli, con e senza i risultati di `reuse-search.cjs`: copie di funzioni già presenti da 4 a 1, circa un terzo di codice in meno, test 11/11 in entrambi i casi.
- Il worker usa il 27% di token in più. Una sola esecuzione per caso: è un'indicazione, non una prova.
- Dettagli e tabella in `docs/Caronte_Misura_Riuso.md`.

## RIUSO: scelta di riuso scritta nelle deleghe di scrittura

- Ogni delega di scrittura dichiara in INPUT `RIUSO: <percorso>#<simbolo>` oppure `RIUSO: nessuno: <motivo>`. Se manca o è malformato, la delega è negata con `brief_invalid`.
- Il validatore controlla solo forma, esistenza del file e simbolo. Non valuta la scelta e `nessuno: <motivo>` è sempre accettato. Per correzioni meccaniche, test e documenti: `RIUSO: nessuno: nessuna funzione nuova`.
- Nuova decisione `dec-20261227-riuso-scelta-scritta`, che supera `dec-20261226-riuso-suggerimento`.

## Analisi statica: avviso, /correggi-lint e controllo in CI

- A inizio sessione Caronte avvisa solo se l'elenco dei problemi esistenti cresce o se cambiano le regole. Altrimenti resta in silenzio.
- `/correggi-lint` corregge i problemi a piccoli gruppi, con test e commit separati. Parte solo se lo chiede l'utente.
- Comandi nuovi: `lint.cjs prune`, `lint.cjs groups` e `lint.cjs notice`.
- Stop dopo due correzioni fallite sullo stesso problema: contano anche i fallimenti lint con la stessa chiave in `lint-failed.json`.
- Le PR su Windows e Ubuntu eseguono il lavoro `lint` della CI. Se lo strumento non gira, il lavoro fallisce.

## Analisi statica: blocco dei problemi nuovi

- `ub-quality --receipt` confronta i file del piano con la versione di base di `review.json`. Un problema nuovo ferma il giro prima di copertura e mutator (uscita 1, `output/lint-failed.json`).
- I problemi vecchi non bloccano, ma vanno corretti nella stessa fase o citati nell'handoff con id e motivo. Le eccezioni motivate (almeno 20 caratteri) stanno in `.caronte/lint/eslint-exceptions.json`.
- Se lo strumento manca il giro si ferma e indica `node tools/static-analysis/lint-tools.cjs install`. Le ricevute chiuse prima restano valide.
- Comandi nuovi: `lint.cjs check --base <sha> --json <file...>`, `lint.cjs expected`, `lint.cjs old <file...>`.
- Il kit installa `tools/static-analysis` nei progetti.
- Limiti: l'avviso di inizio sessione e `/correggi-lint` arrivano con la PR successiva.

## Analisi statica per JavaScript e TypeScript (solo avvisi)

- ESLint 10.17.0 ed eslint-plugin-sonarjs 4.2.3, versioni fissate con lockfile, si installano fuori dal repository con `node tools/static-analysis/lint-tools.cjs install`.
- `node tools/static-analysis/lint.cjs scan` controlla tutto il codice e scrive l'elenco dei problemi esistenti in `.caronte/lint/eslint-baseline.json`. `lint.cjs check <file>` segnala solo i problemi nuovi.
- ub-quality con `--receipt` lo esegue dopo i tipi e prima di copertura, crapper e mutator e stampa gli avvisi, senza cambiare esito né ricevuta. Se lo strumento manca scrive «lint non eseguito», mai «superato».
- 22 regole accese e 13 spente, ciascuna con il motivo. Le regole su complessità e duplicati sono spente perché le coprono crapper e dryer.
- Misure su Caronte: scansione completa in 6 secondi, 208 problemi esistenti, mediana di 1 problema nuovo per PR sulle ultime 10.
- Limiti: per ora vale nel repository di Caronte e non viene distribuito con il kit. Il blocco sui problemi nuovi arriva con la voce sopra; l'avviso all'utente e il comando di correzione con la PR successiva. Non provato su Windows con lo strumento vero.

## Controllo qualità per TypeScript

- La ricevuta di qualità accetta anche i test vitest e jest, oltre a `node --test`. Il registro dei runner è in `.claude/routing/runners.cjs`. Le ricevute con `node --test` restano identiche e valide.
- Corretto: con un progetto TypeScript la scelta dei test per il mutator poteva escludere il test giusto. Ora segue `.ts`, `.tsx`, `.mts` e `.cts`, gli import `.js` che indicano un `.ts` e i file `index`; quello che non si può provare tiene il test.
- Se nella radice c'è `tsconfig.json`, il `tsc` del progetto controlla i tipi. Bloccano solo gli errori nei file del piano.
- Il percorso leggero vale anche per codice TypeScript con test node, vitest o jest.
- Il percorso leggero e la chiusura del debito leggono i test di tutti e tre i runner; un piano con runner diversi è negato, perché la ricevuta ha un solo comando di test.
- Modelli in `formal/ts-quality/` (TLA+ per il ciclo della ricevuta, Z3 per la scelta dei test), con `node formal/gate.cjs --suite formal/suites/ts-quality.json`. `docs/confronto-formale.md` riporta che cosa hanno trovato TLA+ e Z3 rispetto a test, crapper e mutator.
- La prova dall'inizio alla fine con vitest 5.1.2, jest 30.5.2 e `node --test` su un piccolo progetto TypeScript dà una ricevuta valida.
- Limiti: vitest, jest, il plugin di copertura e typescript sono dipendenze del progetto; Caronte non li installa e si ferma con un messaggio se mancano. `node --test` non esegue `.tsx`.

## Registro delle decisioni

- `docs/decisioni/`: un file `.md` per decisione, con un nome che dice che cosa è stato deciso. Contiene le prime 12 decisioni di Caronte e non viene distribuita.
- `tools/ptc-local/decision-search.cjs` trova fino a 5 decisioni pertinenti e ne cita fonte e percorso (`--json`, `--all` per le superate); `--check` controlla il formato dei file. Riusa la ricerca di `reuse-search.cjs`.
- `CLAUDE.md` e le skill `decisione` e `procedure` chiedono di cercare prima di scegliere.
- Limiti: ricerca lessicale con sinonimi fissi, quindi richieste con parole diverse possono non trovare nulla; parole di una lettera ignorate (C, C++). Il controllo del formato è un comando e un test, non blocca nulla. Nessun collegamento a Teseo: solo campi compatibili.

## Ricerca dei componenti da riusare

- `tools/ptc-local/reuse-search.cjs` riceve un obiettivo in italiano o in inglese e restituisce al massimo 5 funzioni JavaScript esistenti (.js, .cjs, .mjs), con file e riga, firma, export, file che le usano e test (`importa` o `nomina`); `--json` per l'uscita strutturata. Nessun modello, nessuna dipendenza, nessuno stato: indice in memoria a ogni esecuzione.
- Punteggio lessicale pesato per rarità su nome, commento, parametri e percorso, con un glossario tecnico italiano-inglese esplicito; le funzioni esportate pesano di più. Sotto la soglia non suggerisce nulla (uscita 1).
- Limiti: solo dichiarazioni di primo livello e metodi di `module.exports` (niente metodi di classe né funzioni annidate); parole fuori dal glossario non collegano le due lingue; file ignorati da Git, node_modules, .icm, target, symlink e file oltre 256 KB esclusi; 5000 file al massimo. Un risultato sostenuto da una sola parola si mostra solo se più della metà delle parole della richiesta esiste nel progetto: una richiesta pertinente con parole rare accanto a un solo nome noto può restare senza risultati, e una richiesta estranea fatta di parole comuni del progetto può ancora riceverne. Pertinenza misurata su 12 richieste reali di Caronte (soglia 10/12, 3/4 su quelle tenute da parte) e 4 richieste senza risultati.
- La procedura feature lo indica al passo P1. Il riuso resta un suggerimento: nessun controllo lo impone.

## Procedure fisse

- Nuova skill `procedure` con tre procedure (bug, nuova funzione, refactoring): ogni passo ha input, uscita e verifica, e ogni procedura dice quando non usarla e quando fermarsi. FSR la suggerisce per richieste in italiano e in inglese.
- `/implementa` rimanda alla procedura pertinente.
- Limiti: FSR suggerisce la skill se la richiesta contiene almeno 3 o 4 parole della sua descrizione; richieste molto corte, come «fix the login bug», restano sotto la soglia, che non è cambiata. La ricerca è provata solo con un indice di prova.
- Il test rosso prima della correzione è dichiarato nell'handoff, non ancora verificato da una ricevuta.

## Stop dopo due correzioni fallite

- Dopo due correzioni fallite di fila sullo stesso test, Caronte nega la terza delega di scrittura finché una prova di soli test non conferma o smentisce la premessa (`PREMESSA` in INPUT).
- Timeout, errori di avvio, ricevute obsolete e piani di soli test non contano. Il conteggio riparte quando il test passa.
- Il controllo è in `.claude/routing/attempts.cjs`, chiamato da `validate-agent-brief.cjs` prima di aprire la delega. Legge i piani già salvati e non aggiunge stato.
- Limiti: la causa è riconosciuta dal test che fallisce, non dall'ipotesi scritta; il valore della prova resta da valutare nella revisione del diff.

## Avviso per isolare i subagent

- Con ECC completo, isolamento spento e subagent senza piano, Caronte mostra un invito ad attivare l'isolamento: compare una volta per sessione e non blocca la delega.
- Il messaggio non è ancora stato provato in una sessione reale di Claude Code.
- Su Windows usa Caronte in WSL2 con Sandlock: con `--backend mxc` ogni esecuzione risponde `run-non-attestato`.

## PTC solo dove conviene

- Il coordinatore non può più usare `mcp__ptc__ptc_run` (negato sempre, `ptc_scope`); `ptc_validate` costa 0.
- Gli agent con Bash e quelli sconosciuti sono negati; restano ammessi ricerca-haiku, decisione-opus, i reviewer ECC ed Explore.
- Il server MCP accetta solo `icm_summary`, `file_stats` e `multi_grep`, altrimenti `E_SCOPE`; il CLI è invariato.
- Limiti: l'allowlist è per nome (blocca anche un agent dell'utente senza Bash); le suite del banco con altre ricette o piani liberi non sono più ripetibili via MCP.
- L'aggiornamento è senza conflitti: `previous-files.json` è esteso con gli hash precedenti.

## Correzioni del kit

- D1: i test TypeScript del runner node di `delivery.cjs` partono senza opzioni da Node 22.18; da 22.6 a 22.17 usano `--experimental-strip-types`; nelle versioni precedenti l'errore indica il requisito.
- D2: con RTK configurato l'installatore aggiunge a `permissions.allow` e `permissions.ask` 20 regole minime (`rtk-permissions.cjs`): lettura Git e `delivery.cjs plan|review|handoff` consentiti, `apply` e i comandi Git con `--output`, che scrivono file, con richiesta. Le regole si rimuovono se RTK non è più configurato; quelle dell'utente restano.
- D3/D4: `tools/ub-quality/ub-quality.cjs` e `docs/Caronte_Autopilota.md` vengono installati e aggiornati.
- `ub-quality.cjs --run` non lascia più `.metrics/` nella root: la parcheggia in `.caronte/.metrics` (riusata dal mutator al giro successivo) oppure la elimina se `.caronte` manca; una `.metrics` dell'utente non si tocca.
- Aggiornamento: `previous-files.json` include in `sidebarHashes` gli hash precedenti dei file del kit per evitare falsi conflitti.

## PTC v3

- Ricette del runner (vedi `docs/Caronte_PTC_Ricette.md`), router, handle di sessione, cache, apprendimento controllato, benchmark offline.
- Installer: i file generati di `tools/ptc-local` (fixture, report, log, jsonl) non vengono copiati; `previous-files.json` ha il gruppo `ptcV3Hashes` (origine c6d3983) per aggiornare senza conflitti.
- Compatibilita: i piani v1 restano invariati; nuovo codice di uscita `E_INCOMPLETE` (7). Opt-out: `CARONTE_PTC_MCP=off`.

## Percorso leggero e debito di qualità

- Per un lavoro piccolo ora basta `LAVORO_LEGGERO: <motivo>` in INPUT, insieme a un piano con REVIEW_ID, test mirati e criteri, al posto di una fase ICM. Le soglie e i percorsi sensibili sono in `.claude/routing/policy.json` (`lightPath`).
- È predefinito nei progetti installati e spento nel repository del kit (`CARONTE_LIGHT=off`).
- Un file di codice modificato apre un debito di qualità che blocca la scrittura successiva. Si chiude con `light-path.cjs close <id>` oppure con `RIMEDIO: <id>`; per un rimedio ICM si usa `settle <id>`. Vedi `.claude/routing/CONSEGNA.md`.

## Autopilota ICM

- Avanza da solo un run approvato dall'utente con `autopilota approva <manifest> <impronta8>`. Comandi `autopilota stato` e `autopilota stop`.
- Si ferma se serve una scelta, al secondo controllo fallito, se non ci sono progressi, se il manifest cambia o ai limiti (24 ore, 3.000.000 di token del coordinatore).
- Provato con eventi simulati. Guida: `docs/Caronte_Autopilota.md`.

## Ricevuta di qualità

- `quality-receipt.cjs` passa alla versione 2, con il dryer obbligatorio. Le ricevute v1 restano accettate.

## ub-quality

- Il mutator prova le funzioni che contengono le righe cambiate secondo `review.json`; se il diff manca o non individua le funzioni, prova tutto il file.
- Esclude i test che sicuramente non usano il file: la selezione è per file, non per riga.
- Se codice e test sono identici, o se si sono solo aggiunti test in fondo, riprova solo i mutanti sopravvissuti. `--full` disattiva riuso e limite alle funzioni modificate.
- Processi paralleli: i processori meno uno, regolabili con `--workers`.
- Nuove opzioni: `--workers` (oppure `UB_MUTATOR_WORKERS`), `--full`, `--all-tests`, `--compare`.
- Il kit distribuisce anche `tools/ub-quality/bail-runner.cjs`.

## Installazione

- `repository-setup.cjs`: `findExclude` ora funziona anche quando la root è raggiunta da un link o da un percorso breve di Windows.

## PTC dopo la v3

- `ptc_run` si usa solo da agent di sola lettura senza Bash e solo per `icm_summary`, `file_stats` e `multi_grep`. Il server `ptc` resta registrato di default (opt-out `CARONTE_PTC_MCP=off`).
- La descrizione di `ptc_run` contiene 14 ricette. I glob accettano le graffe. `file_headers` è uscito dal preambolo.

## Benchmark del kit

- Nuovo banco `tools/caronte-bench`, con gli esiti in `doc/14-Benchmark.md`.
