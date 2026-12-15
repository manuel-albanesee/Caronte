# Dossier di accettazione: isolamento opt-in dei subagenti

Stato: bozza onesta della fase 08. Ogni riga dice cosa e stato eseguito davvero. Dove manca una prova c'e scritto "non attestato".

## Decisione di prodotto

L'isolamento e opt-in, mai di default. Lo si attiva con `caronte isolate enable --backend sandlock|mxc` e lo si ripristina con `caronte isolate disable`. `install-project` e `update` non impostano le variabili `CARONTE_ISOLATION*`. Il backend `fake` richiede `--allow-simulated`, e un backend simulato non attesta alcun confinamento reale.

## Classi di evidenza

- ESEGUITO: test eseguito su un host reale (qui: Windows build 22631 per i test di unita; MXC build 26200 per la fase 04).
- SIMULATO: test ripetibile con backend `fake` o iniettato. Verifica la logica di Caronte, non il confinamento.
- NON ATTESTATO: manca backend, host o canale. Nessuna affermazione.

## Tabella V01-V18

| V | Esito | Classe | Riferimento |
|---|---|---|---|
| V01 | Probe positivo/negativo, spawn non avviato con backend assente, nessun fallback non confinato | SIMULATO (adapter reali: binario assente => BLOCCATO, `run-non-attestato`) | tests/isolation.test.cjs, test "V01 ..." |
| V02 | Ruoli revisore/implementatore con rifiuto di modifica fuori dal proprio output | NON ATTESTATO: nessun test nominato V02; la separazione per ruolo e coperta solo come stato privato per run (V06) | tests/isolation.test.cjs "V06 stato privato ..." (parziale, simulato) |
| V03 | Copia modificabile e diff atteso | NON ATTESTATO come V03; il congelamento della patch e provato in V11 (simulato) | tests/isolated-delivery.test.cjs "V11 freezeCandidate ..." |
| V04 | File esterno e variabile del genitore negati | ESEGUITO per MXC ProcessContainer su host build 26200 con Node (fase 04); SIMULATO con `fake` (RNF-01). Sandlock ESEGUITO su WSL2 (Ubuntu 24.04, kernel 6.18.58.1, Landlock ABI v7, Sandlock 0.9.2, Node 24.24.0): lettura fuori perimetro e scrittura in HOME negate, scrittura nella cwd consentita, il figlio eredita il confinamento; /etc/passwd, /etc/shadow e /etc/resolv.conf negati. Su kernel 5.15 (ABI v1) `sandlock check` era UNSUPPORTED e `sandlock run` falliva chiuso | docs/Caronte_Evidenze_P1_MXC.md; tests/isolation.test.cjs "RNF-01 (P0) ..." |
| V05 | Rete negata | ESEGUITO per MXC su build 26200 (rete loopback negata con Node, fase 04). Le varianti UI granulari della fase 05 NON sono state eseguite (host corrente build 22631, PSEC assente). Sandlock ESEGUITO su WSL2 kernel 6.18: rete negata di default (EACCES, controllo positivo fuori sandbox = connesso), riapribile solo con --net-allow. Su kernel 5.15 con `--allow-degraded` (solo diagnosi) la rete NON era bloccata | docs/Caronte_Evidenze_P1_MXC.md; tests/mxc-probe.test.cjs (si salta senza PSEC) |
| V06 | Esportazione dal commit, ignorati/staging esclusi, git-dir non esportato | SIMULATO (esportazione reale su repo temporaneo, nessun worker confinato) | tests/isolation.test.cjs "V06 ..." |
| V07 | Percorsi con spazi/Unicode, link e collisioni rifiutati | SIMULATO/ESEGUITO su questo host per le regole di percorso; il test dei symlink si salta se non creabili | tests/isolation.test.cjs "V07 ..." |
| V08 | Timeout, annullamento, retry, limite output | SIMULATO (albero processi con backend fake) | tests/isolation.test.cjs "V08 ..." |
| V09 | Chiamate Claude per Bash, PowerShell, Read, Edit, Write | NON ATTESTATO: nessun canale Claude reale provato | nessuno |
| V10 | Avvio diretto vs modalita protetta | NON ATTESTATO: nessun canale Claude reale provato. Esiste solo il collegamento opt-in fail-closed di delivery/ICM (simulato) | tests/isolation-wiring.test.cjs |
| V11 | Delivery/ICM: positivo, zero match, candidato alterato | SIMULATO | tests/isolated-delivery.test.cjs "V11 ..." |
| V12 | Report incompleto/digest diverso; solo verificato e approvato arriva all'apply | SIMULATO | tests/isolated-delivery.test.cjs "V12 ..." |
| V13 | Apply con modifiche estranee, conflitto, cambio HEAD, replay | ESEGUITO su repo git temporaneo (nessun backend coinvolto) | tests/isolated-delivery.test.cjs "V13 ..." |
| V14 | Apply concorrenti e interruzione | ESEGUITO su repo git temporaneo | tests/isolated-delivery.test.cjs "V14 ..." |
| V15 | Telemetria disattivata, diagnostica con dati fittizi, retention | NON ATTESTATO per l'isolamento: `tests/telemetry.test.cjs` copre la telemetria generale, ma non e stato mappato a V15 riga per riga. Diagnostica: solo `caronte isolate status` | tests/telemetry.test.cjs (non verificato come copertura di V15) |
| V16 | Windows Sandbox in modalita assistita | ESEGUITO (assistito, manuale) il 2026-12-14 su Windows 11 Pro build 22631: profilo `.wsb` generato da `caronte isolate sandbox-profile`, VM aperta a mano dall'utente e `verifica.ps1` eseguito dall'utente nella VM (Caronte non avvia la VM). Esito letto da `esito.json` come dato non attendibile: utente WDAGUtilityAccount; rete_aperta=false (TCP a 1.1.1.1:80 non riuscita in 4 s); input_scrivibile=false (ReadOnly); output_scrivibile=true; sul Desktop del guest solo caronte-input e caronte-output; unico disco C:\; appunti_scrivibili=true (appunti interni al guest: non dimostra ne esclude il passaggio verso l'host, non testato dal lato host). Limiti: avvio e script manuali, nessuna attestazione automatica, nessun canale di restituzione verificato da Caronte, ProtectedClient non verificato, una sola build/host | tests/isolation-sandbox.test.cjs; docs/Caronte_Guida_Windows_Sandbox.md |
| V17 | Regressione Node 22/24, Windows/Linux; installazione idempotente e rollback del profilo opt-in | Rollback: ESEGUITO su questo host (tests/isolation-rollback.test.cjs, Node 22.23.5, Windows). Matrice CI: configurata, NON eseguita da questa fase (vedi sotto). Idempotenza di `enable`: tests/isolate-cli.test.cjs | tests/isolation-rollback.test.cjs, tests/isolate-cli.test.cjs |
| V18 | Pilota completo su progetto fidato per piattaforma | NON ATTESTATO: nessun pilota eseguito | nessuno |

## Backend e capacita attestati

- MXC ProcessContainer: provato su un host Windows build 26200 (fase 04). Node parte solo con `UiPolicy.Disable=false`. Con Node reggono le negazioni di file esterno, variabile del genitore e rete.
- MXC, varianti UI granulari (fase 05) e PowerShell: NON eseguite. L'host corrente e build 22631 senza PSEC, e la sonda si salta con il motivo.
- Sandlock: eseguito e attestato SOLO su questo host/kernel (WSL2, kernel 6.18, Sandlock 0.9.2, 2026-12-15); suite completa su Linux con vero Sandlock: 305 test, 303 pass, 0 fail, 2 skip; flusso CLI reale `isolate enable --backend sandlock` -> `isolate run` -> `isolate disable` verificato. MXC resta `run-non-attestato`.
- Windows Sandbox (V16): eseguito solo in modo assistito e manuale su una build (22631), vedi tabella; nessuna attestazione automatica, ProtectedClient e appunti verso l'host non verificati.
- Canale Claude reale: non attestato (V09, V10).
- Backend `fake`: ripetibile, ma non attesta confinamento reale.

## Matrice CI

`.github/workflows/tests.yml` esegue `node --test tests/*.test.cjs` su ubuntu-latest e windows-latest con Node 22 e 24 (4 combinazioni, `fail-fast: false`). Questa fase non ha potuto eseguirla: l'esito CI resta da leggere sul repository. Localmente il test mirato e stato eseguito solo su Windows con Node 22.23.5. Il nuovo test non dipende da percorsi Windows, ma non e stato provato su Linux.

## Migrazione

Nessuna migrazione automatica. Un progetto esistente resta senza isolamento finche l'utente non esegue `enable`. `enable` salva una copia del file in `.claude-routing-backups/` e modifica solo le quattro chiavi `CARONTE_ISOLATION*` in `env` di `.claude/settings.local.json`.

## Diagnostica

Si usa `caronte isolate status`: stato attivo/non attivo, backend, modulo, avviso se il modulo non e quello del kit, esito del probe. Con isolamento attivo e probe fallito esce con 78 e delivery/ICM si fermano (fail-closed). Non c'e un sottocomando `diagnose`. Campo mancante da annotare: lo stato non riporta il percorso dell'ultimo backup.

## Rollback

`caronte isolate disable` rimuove solo le variabili `CARONTE_ISOLATION*`; se `env` resta vuoto viene eliminato. Provato in tests/isolation-rollback.test.cjs: dopo `enable` + `disable` il file `settings.local.json` e identico byte a byte allo stato iniziale, per due cicli consecutivi, con altre chiavi preservate. Condizione: lo stato iniziale deve essere gia nella forma del serializzatore (JSON a 2 spazi con newline finale); un file formattato in altro modo viene riscritto in quella forma al primo `enable`/`disable`, e il file originale resta nel backup. Senza settings iniziale, dopo `disable` resta `{}` (il file non viene rimosso).
`install-project --dry-run` e provato come non attivante. `update` NON e stato eseguito: e provato solo per analisi statica che `caronte.cjs` e `install.cjs` non contengono `CARONTE_ISOLATION`.

## Decisioni

- Supporto Node 22: non decisa. La CI lo include, ma non e stata letta alcuna evidenza per questa fase.
- Integrazione Headroom con l'isolamento: non decisa, non provata.
- Isolamento di default: deciso dall'utente, no.

## Basi metodologiche

Principi di progetto, non prove che il prodotto li soddisfi.

- Saltzer e Schroeder, "The Protection of Information in Computer Systems", Proceedings of the IEEE, 1975 (peer-reviewed): fail-safe defaults, complete mediation, least privilege, economy of mechanism. Ispirano il comportamento fail-closed e l'opt-in.
- Wei e Pu, "TOCTTOU Vulnerabilities in UNIX-Style File Systems: An Anatomical Study", USENIX FAST 2005 (peer-reviewed).
- Borisov et al., "Fixing Races for Fun and Profit: How to abuse atime", USENIX Security 2005 (peer-reviewed).
- Tsafrir et al., "Portably Solving File TOCTTOU Races with Hardness Amplification", USENIX FAST 2008 (peer-reviewed). I tre lavori sui TOCTTOU motivano il controllo dei percorsi e dei link.
- Wu et al., "IsolateGPT", NDSS 2025 (peer-reviewed).
- Debenedetti et al., "AgentDojo", NeurIPS Datasets and Benchmarks 2024 (peer-reviewed).
- Zhan et al., "InjecAgent", Findings of ACL 2024 (peer-reviewed).
- "Design Patterns for Securing LLM Agents against Prompt Injections", arXiv 2506.08837 (preprint, NON peer-reviewed).

## Non eseguito

Probe MXC UI granulare, canale Claude, pilota V18, `update`, Node 22 su Linux, CI ospitata. La suite completa su Linux e Node 24 e Sandlock sono eseguiti localmente in WSL2 e NON in una CI ospitata. Windows Sandbox: eseguito solo assistito/manuale (V16), nessuna esecuzione automatica.

## Requisiti Sandlock

- Kernel Linux >= 6.12 (Landlock ABI v6+) oppure kernel WSL Microsoft 6.18; `sandlock check` deve dire Status OK.
- Limiti noti: /etc/hostname e /etc/hosts sono virtualizzati da Sandlock (valori fittizi); memoria di default 4096M (con 1024M `node --test` falliva); /etc/ssl in lettura; rete sempre negata salvo --net-allow; un solo host testato.
- Non attestati: MXC fase 05 (PSEC assente), canale Claude reale, V18, Node 22, CI ospitata.
