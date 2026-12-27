# Caronte — guida del kit 2.4.0

Aggiornato il 26 dicembre 2026. Brief preparati dal coordinatore, ricerca e sviluppo delegati per scopo, ripresa ICM verificabile. Il kit conserva Headroom e gli hook esistenti. Ricerca e benchmark esterni sono in [RICERCA.md](RICERCA.md).

## Installazione

Servono Git, Node.js 22+, Python 3.13 (richiesto da FastSkillRetrieval) e Claude Code 2.1.327+. Per installare RTK su Windows serve WinGet se il binario manca.

Nel clone permanente di Caronte esegui `npm link` una volta per collegare il comando `caronte` al clone. Da quel momento `git pull` aggiorna anche il comando collegato. L’installer mostra il percorso del clone e la revisione usata. Apri la root del progetto e lancia:

```powershell
caronte install-project
```

Il comando installa Caronte, ECC, Headroom, RTK e FastSkillRetrieval nella cartella corrente. FastSkillRetrieval è obbligatorio: viene scaricato dal [repository ufficiale](https://github.com/manuel-albanesee/FastSkillRetrieval) a una revisione fissata in `.caronte/.fsr/venv` e richiede Python 3.13. Senza di lui l’installazione risulta incompleta. All’avvio di ogni sessione costruisce o aggiorna in background l’indice `.caronte/.fsr/index/claude` (la prima volta circa 3 minuti); indicizzazione e suggerimenti non si disattivano. FastSkillRetrieval è registrato anche come server MCP `fsr` in `.mcp.json` del progetto (modalità registry) da `caronte install-project` e `caronte update`: i tool di lettura (`search_capabilities`, `plan_capabilities`, `prepare_capability_use`, `load_capability`, `read_capability_resource`, `registry_diagnostics`) sono consentiti senza richiesta in `.claude/settings.local.json`; i tool operatore (`discover_capabilities`, `inspect_capability_source`, `submit_capability_descriptor`, `publish_catalog`) chiedono conferma.

Tutti i dati locali delle dipendenze stanno in `.caronte/` nella root del progetto, esclusa da Git con un proprio `.gitignore`: `.caronte/.fsr` (FastSkillRetrieval), `.caronte/.headroom` (runtime, workspace e configurazione di Headroom) e `.caronte/.rtk` (configurazione, database, recall, tee e audit di RTK; il binario resta al gestore pacchetti). L’installer scrive in `.claude/settings.local.json` le variabili che puntano a queste cartelle. Aggiungi `--dry-run` per vedere le modifiche previste oppure `--verify` per verificare l’installazione.

Nel terminale interattivo Caronte mostra il logo ASCII arancione, una percentuale per ciascun componente, aggiornata al completamento delle fasi, e le percentuali di download degli strumenti che le espongono. Le copie riutilizzate sono indicate durante il controllo. I messaggi di avanzamento usano stderr. Il riepilogo JSON finale esce su stdout.

Caronte cerca Headroom nel PATH e nella cartella utente `.local/bin`. Una copia funzionante viene riutilizzata prima dell’ambiente del progetto. Se Windows nega l’avvio e manca un’altra copia funzionante, il riepilogo indica l’eseguibile bloccato.

Caronte riusa ECC se il plugin è già abilitato, registrato per il progetto o l’utente, e il suo percorso contiene GateGuard. Cerca RTK anche nelle directory utente di Scoop, WinGet e Cargo. `caronte start` aggiunge il percorso RTK selezionato al PATH della sessione Claude Code.

Per puntare direttamente all’eseguibile Headroom già installato, passa il suo percorso:

```powershell
caronte install-project "--headroom-path=C:\strumenti\headroom.exe"
```

Puoi indicare anche `--ecc-path=<directory>` per un plugin ECC già abilitato in Claude Code e `--rtk-path=<eseguibile>` per RTK. La riscrittura Bash richiede anche che il binario RTK scelto sia raggiungibile col nome `rtk` nel PATH. I percorsi espliciti vengono salvati nei settings locali del progetto e usati dalle verifiche successive.

Puoi anche avviare lo script direttamente dal clone o da uno ZIP estratto in una cartella separata dal progetto:

```powershell
node --test tests/routing.test.cjs
node install.cjs "C:\percorso\mio-progetto" --dry-run
node install.cjs "C:\percorso\mio-progetto"
node install.cjs "C:\percorso\mio-progetto" --verify
```

L'installer copia i componenti `.claude`, inserisce un blocco aggiornabile in CLAUDE.md e integra gli hook in `.claude/settings.local.json`. Conserva proxy, permessi e altri hook. Se trova gli hook di routing del kit nello scope di progetto, li migra allo scope locale per evitare duplicazioni; gli hook estranei restano al loro posto. Imposta Sonnet/medium solo se quelle impostazioni locali non esistono già; mostra il modello locale risultante. Flag CLI, variabili d'ambiente e policy possono prevalere. Se il tuo modello era diverso e vuoi la baseline proposta avvia `claude --model claude-sonnet-5-5 --effort medium` tramite il tuo collegamento Headroom abituale.

È ripetibile: una seconda installazione identica non cambia file. Prima di scrivere verifica conflitti sui file del kit; accetta automaticamente i file originali dei kit da 1 a 2.2. Se hai personalizzato un file che collide, si ferma prima delle modifiche, così Claude può integrare il diff preservando le personalizzazioni. I settings devono essere JSON valido; per JSON con commenti serve un merge consapevole. Il backup delle modifiche è in `.claude-routing-backups/<data>/`, con manifest dei file preesistenti. Non includere backup con configurazioni locali nel repository pubblico.

Dopo l’installazione avvia Claude Code dalla root del progetto:

```powershell
caronte start
```

Il comando mostra il logo con il link GitHub e usa la copia Headroom selezionata dall’installer. Puoi passargli le opzioni di Claude Code, per esempio `caronte start --resume`.

L’avvio salta per impostazione predefinita la preparazione di Serena gestita da Headroom. Per abilitarla esplicitamente usa `caronte start --code-memory serena`. Caronte mostra il percorso scelto e lancia direttamente Headroom. Le verifiche della CLI avvengono durante l’installazione o con `caronte install-project --verify`. Se il percorso salvato è mancante, Caronte cerca Headroom nel PATH, in `.local/bin` e poi nella copia del progetto. Se Windows nega l’avvio dell’eseguibile selezionato, Caronte riporta l’errore.

Puoi anche aprire Claude Code nella root del progetto e incollare il [prompt di installazione autonoma](INSTALL_PROMPT.md). `--verify` verifica i file, ECC, il runtime Headroom, FastSkillRetrieval e l’hook RTK. Se un’installazione precedente aveva solo Caronte, riesegui `caronte install-project` per aggiungere le dipendenze.

Per avviare Headroom con il Python dell’installazione `uv` esistente, usa questo comando. Caronte cerca nella directory standard degli strumenti `uv` o in `UV_TOOL_DIR`, se impostata.

```powershell
caronte start --headroom-python --verbose
```

Per un interprete in un altro ambiente, puoi indicare il percorso assoluto con `--headroom-python=<percorso>`.

Usa `caronte install-project --headroom-python` per riusare lo stesso ambiente durante l’installazione. Usa `caronte install-project --verify --headroom-python` per verificarlo in un progetto già installato.

## Aggiornamento automatico di Caronte

Quando avvii con `caronte start` da un progetto già installato, Caronte applica la revisione del clone locale prima di aprire Claude Code. Se trova file della sidebar distribuiti dal kit che differiscono dalla versione attesa, li salva nel backup e installa quelli della nuova revisione. Le modifiche locali ai file gestiti fuori dalla sidebar continuano a richiedere una risoluzione del conflitto.

Se avvii Claude Code direttamente, puoi ottenere lo stesso aggiornamento con l’hook utente.

Per aggiornare tutto a richiesta, esegui dalla root del progetto, con le sessioni chiuse:

```bash
caronte update
```

Il comando applica la revisione committata del clone locale di Caronte (esegui prima `git pull` nel clone se vuoi le novità remote), poi aggiorna ECC, RTK, FastSkillRetrieval e il runtime Headroom installato nel progetto. Per ogni componente stampa la versione in uso e l’esito; un errore lascia in uso la copia precedente e chiude con codice 1. Una CLI Headroom esterna (PATH o uv) resta al suo gestore.

Attiva l'hook una volta nel clone Git che userai come sorgente. Su Windows, per
esempio:

```powershell
Set-Location "C:\git\Caronte"
git pull --ff-only
node .\install.cjs --enable-auto-update
```

Da quel momento basta eseguire `git pull --ff-only` nel clone di Caronte e
avviare o riprendere Claude Code nella root del progetto. L'hook utente
`SessionStart` riconosce anche le installazioni precedenti con il blocco Caronte
in `CLAUDE.md` e il relativo hook nel progetto. Ogni worktree con Caronte
installato viene aggiornato al proprio avvio.

La versione del kit è il commit Git registrato in
`.claude-routing-backups/caronte-install.json`. Caronte legge i file
committati in `HEAD` dal clone locale e applica solo revisioni successive.
Il controllo funziona senza rete. Il merge mantiene i permessi, gli hook
estranei e la configurazione di ECC. I conflitti nei file gestiti rimandano
l'aggiornamento e producono un messaggio con il percorso da verificare.
Gli aggiornamenti applicati conservano un backup. Le eventuali risorse già
caricate da Claude Code all'inizio della sessione vengono rilette al riavvio.

L'aggiornamento del kit funziona anche senza RTK o WinGet. L'installer manuale
continua a gestire ECC, Headroom e RTK. Il controllo delle dipendenze segue
[la propria procedura](DIPENDENZE.md).

Se sposti il clone, esegui di nuovo `--enable-auto-update` dalla nuova posizione.
Per rimuovere l'hook utente usa `node install.cjs --disable-auto-update`.
Se un'interruzione forzata lascia `.claude-routing-backups/.caronte-install.lock`,
rimuovilo solo dopo aver verificato che nessuna installazione sia in corso.

## RTK per Git, build e test

`node install.cjs` cerca RTK (Rust Token Killer) nel PATH e nelle posizioni utente più comuni e verifica binario e comandi. Se manca lo installa con WinGet (`rtk-ai.rtk`, scope utente) su Windows. Su macOS e Linux usa Homebrew o Cargo, oppure una release ufficiale verificata in `~/.local/bin` se trova `curl` e `tar`. Il dry-run mostra il metodo previsto.

Il kit registra un hook Bash in `.claude/settings.local.json` e invoca RTK dopo il via libera di GateGuard. Per impostazione predefinita usa il GateGuard incluso nella copia di ECC del progetto.

In PowerShell puoi eseguire direttamente i comandi compatibili, per esempio `rtk git status`. Dopo l'installazione riapri il terminale se WinGet ha appena aggiornato il PATH. Controlla `rtk --version` nel terminale e `/hooks` in Claude Code. Fai eseguire `git status` tramite Bash e controlla le attività RTK con `rtk gain --history`.

Se l'installer trova un altro programma con nome `rtk`, ti segnala la collisione. Con una versione vecchia priva di hook nativo riusa un hook legacy già configurato o indica di aggiornare RTK. Se RTK resta indisponibile, il routing viene comunque installato e il comando termina con codice 1 e un motivo nel campo `rtk.error`. Risolto il problema, puoi rieseguire lo stesso comando.

[Riferimento RTK per installazione e hook](https://github.com/rtk-ai/rtk/blob/develop/INSTALL.md).

### GateGuard ECC prima di RTK

La sequenza è il comportamento predefinito della riscrittura automatica su Bash. Per usare un altro GateGuard, imposta `CARONTE_ECC_GATEGUARD` oppure passa `--gate-rtk` con il percorso al file
`scripts/hooks/gateguard-fact-force.js` di una copia di ECC che amministri
e consideri attendibile.

```powershell
node install.cjs "C:\progetto" "--gate-rtk=C:\ECC\scripts\hooks\gateguard-fact-force.js" --dry-run
node install.cjs "C:\progetto" "--gate-rtk=C:\ECC\scripts\hooks\gateguard-fact-force.js"
node install.cjs "C:\progetto" --verify
```

Il nuovo hook Bash chiama il modulo GateGuard con il payload originale.
Invoca RTK solo quando il modulo restituisce il payload come via libera.
In caso di riscrittura mantiene gli altri argomenti e lascia il controllo
dei permessi a Claude Code. La sequenza resta configurata agli aggiornamenti.

L'installer sostituisce la registrazione locale RTK standard di Caronte.
Gli hook RTK autonomi riconoscibili nei settings utente o di progetto
devono essere rimossi prima della migrazione. Usa `/hooks` in una nuova
sessione per controllare anche gli hook caricati da plugin e policy.
Se usi il plugin ECC completo, disattiva la sua registrazione Bash autonoma
`pre:bash:gateguard-fact-force` per questa configurazione, così GateGuard
viene eseguito una sola volta. Caronte richiama il modulo direttamente,
quindi il filtro per profilo del runner ECC non si applica a questa
registrazione. La configurazione riguarda Bash. Gli hook ECC per PowerShell
e gli altri tool continuano a seguire la configurazione di ECC.

## ECC e accettazione del lavoro

I sette profili ECC inclusi si aggiungono a quelli del kit. Il coordinatore seleziona il ruolo quando si adatta al problema, prepara un brief autosufficiente e un piano mirato per ogni delega che modifica file. La revisione del lavoro resta all’orchestratore, che apre il diff Git e controlla la ricevuta dei test. L’unico soggetto che esegue la suite completa è l’orchestratore dopo il controllo. La procedura e i runner sono in [.claude/routing/CONSEGNA.md](.claude/routing/CONSEGNA.md).

Avvia Claude Code normalmente dopo l’installazione. Il controllo dei riferimenti ECC e di RTK è in [DIPENDENZE.md](DIPENDENZE.md).

### ECC completo e Caronte

Esegui `caronte install-project` dalla root del progetto.

L’installer scarica il repository completo della release ECC 2.2.3 in
`.claude/skills/ecc/`, lo esclude dall'indice Git locale e lo rende disponibile
come plugin `ecc@skills-dir`. Il primo download richiede accesso a GitHub.
Se hai già una registrazione ECC attiva da un marketplace, Caronte la riusa
per evitare di eseguire gli hook due volte.

Apri una nuova sessione nella root del progetto. `/plugin`, `/agents` e
`/hooks` mostrano i componenti caricati. La configurazione rispetta
l'impostazione dei fork già decisa per il progetto.

- Per i flussi ECC usa i suoi comandi, skill e subagent nativi. Anche le loro
  deleghe generiche conservano il flusso di ECC. Le normali approvazioni di
  Claude Code e gli hook di ECC continuano ad applicarsi.
- Per `/implementa` e gli altri flussi Caronte valgono il brief e i controlli del
  kit. Puoi assegnare un profilo esterno a un piano Caronte dichiarando il nome
  completo e il `REVIEW_ID`. Le deleghe Caronte in sola lettura e le
  sotto-deleghe di un worker gestito usano i profili del kit.
- L'autoformattazione di ECC può aggiornare i file dopo una verifica. Se
  cambia un input, la ricevuta del test diventa obsoleta e va rigenerata
  prima di usare quei risultati per accettare la consegna.

## Messaggi nella chat principale

All’avvio compare un avviso quando il kit aggiorna ECC o RTK. Durante il lavoro, il coordinatore comunica i passaggi che incidono sul risultato o richiedono una decisione. Alla consegna espone l’effetto della modifica, le evidenze che ha controllato e ciò che resta da fare. Per una richiesta di sola analisi, riporta i risultati e le fonti pertinenti.

Esempio di consegna per una correzione .NET:

> **Corretto l’import CSV.** Se manca `Note`, l’import prosegue con il campo vuoto. Le colonne obbligatorie restano validate.
>
> **Diff Git verificato.** `CsvImporter.cs` e `CsvImporterTests.cs`.
>
> **Verifiche.** Tre test mirati passati. Suite completa non eseguita.
>
> **Stato.** Modifica in locale. Nessuna migrazione necessaria.

I riferimenti al diff e alle ricevute vengono dalla verifica dell’orchestratore. I log e i dettagli delle deleghe sono disponibili su richiesta.

## Pannello subagent in Claude Code

Avvia `claude` dalla root del worktree dove hai installato Caronte e conferma la
fiducia nel progetto al primo avvio. Il mod fa parte del progetto e il pannello
si apre automaticamente se Claude Code ha spazio. Usa `/tui fullscreen` per
vederlo sulla destra. In un terminale stretto, `/caronte-panel` lo apre sopra il
prompt. Lo stesso comando lo chiude anche durante una risposta.

La sidebar ha sfondo nero. Il primo 20% contiene il logo e il link GitHub
dell'autore. In Claude Desktop e nell’estensione Claude Code per VS Code il
logo è un SVG dell’ASCII art originale su una griglia da 200 × 100. Nel
terminale viene mostrata la scritta CARONTE arancione. La versione 3D da 47 × 11
caratteri compare quando il riquadro è abbastanza grande. Nei riquadri più
piccoli compare la scritta 3D compatta, oppure la scritta semplice se manca
spazio per cinque righe. Con almeno una delega attiva il logo si riduce a una
riga con CARONTE e il link GitHub (due righe se l’altezza è almeno 12) e lo
spazio passa alle schede; senza deleghe attive resta il logo grande. L’area
centrale mostra l’intestazione `SUBAGENT n/m attivi` (con `· pag a/b` quando
c’è paginazione) e le schede delle deleghe. Cambia pagina con
**↑** e **↓**, oppure con `/caronte-panel prev` e `/caronte-panel next`.
L’ultimo 20% mostra il nome della cartella radice del repository Git, i totali
per input, output, cache read e cache write, e la stima del costo in USD
riportata da Claude Code.

Le schede sono raggruppate per giorno di esecuzione (data locale dell’avvio,
con ripiego sulla data di registrazione). Ogni gruppo ha una riga come
`Oggi · 3`, `Ieri · 2` o `lun 01/12/2026 · 4`, dal giorno più recente. Le
attive restano fisse in cima. Le concluse si paginano a schede intere e
l’intestazione del giorno si ripete in cima alla pagina che lo continua. Sotto
12 righe di altezza le intestazioni dei giorni non compaiono.

Una scheda attiva mostra `▸ ● Attivo · profilo · modello`, il task, l’attività
corrente, la barra di avanzamento e una riga con costo e token. Una scheda
conclusa occupa due righe: `▸ ✓ profilo · task` e `$costo · In x   Out y`. Per
i falliti e gli interrotti compaiono `×` e `■` in rosso, senza la parola di
stato. L’intestazione di ogni scheda è cliccabile: la scheda espansa mostra il
task completo a capo, il modello, la data di avvio o di registrazione, tutte le
operazioni, quattro righe di token (Input, Output, Cache read, Cache write), il
`Costo stim.` e la riga dei test. Lo stato di espansione si azzera a fine
sessione.

Il costo di ogni scheda è un costo stimato: Claude Code riporta solo il costo
di sessione, quindi il pannello lo calcola dai token e dal modello con un
listino interno (USD per milione di token, copia della tabella della skill
`claude-api` aggiornata al 2026-11-03). Riconosce gli id con prefisso `claude-`,
suffisso data e `[1m]`, e gli alias `opus`, `sonnet` e `haiku`. Per un modello
sconosciuto mostra `$ —`, mai un valore inventato. Non applica tariffe
maggiorate per i prompt lunghi su haiku-5-5 né il fast mode. È una stima, non
la fattura: il totale di sessione nel footer è quello di Claude Code e non la
somma delle stime. Costo e token si aggiornano mentre l’agent lavora (il
pannello si ridisegna ogni 900 ms) e si ricalcolano anche per le schede salvate
senza il campo costo.

I colori: l’importo del costo e la barra di avanzamento sono arancioni, il
conteggio token In/Out è grigio, la cache e l’intestazione delle concluse sono
grigio chiaro. Nei terminali stretti, sotto 24 colonne spariscono modello e
cache; sotto 12 righe restano l’intestazione e le schede attive. Il pannello
carica il codice all’avvio della sessione: dopo un aggiornamento riapri Claude
Code o il pannello.

Le schede delle deleghe e i contatori vengono salvati localmente a partire
dalla prima sessione con questa versione della sidebar. Lo storico usa la
directory `.git/caronte-sidebar/` del repository principale, condivisa dai
worktree collegati. I riepiloghi delle deleghe conservano la descrizione
mostrata in sidebar e i nomi degli strumenti. Il pannello usa uno storico
locale distinto dalla telemetria del dashboard.

Seleziona **ASCII** o usa `/caronte-panel ascii` per aprire l'originale.
Usa **←** e **→** per vedere tutte le colonne, oppure digita
`/caronte-panel left` o `/caronte-panel right`. Scorri in verticale per
vedere tutte le righe. Seleziona **Subagent** per tornare al pannello.

Per disattivarlo nei prossimi avvii di quel progetto, esegui dalla root
`claude plugin disable caronte-panel@skills-dir --scope local`. Per riattivarlo
usa `claude plugin enable caronte-panel@skills-dir --scope local`.
Il mod è stato verificato su Claude Code 2.1.327 e si carica insieme al plugin
ECC completo.

| Dato | Come leggerlo |
| --- | --- |
| Stato e attività | Stato nativo dell’agente, descrizione della delega e strumento in esecuzione quando disponibile. |
| In / Out | Token di input senza cache e token generati, dai contatori di Claude Code per l’agente e dai totali dei turni conclusi. |
| Cache ↓ / ↑ | Token letti dalla cache e token scritti in cache durante le richieste dell’agente. |
| Costo stimato | Stima per scheda da token e modello con il listino interno; non è la fattura. |
| Avanzamento | Checkpoint osservati nel piano Caronte del worktree e della sessione. Uno per l’assegnazione, uno per i test mirati se previsti e uno per la revisione del diff. Se la revisione vede test obsoleti, il relativo checkpoint torna incompleto. |

Ogni scheda attiva mostra sempre la barra di avanzamento, in arancione in ogni
stato, anche al 100%. La percentuale è reale solo quando esiste un piano di
consegna del kit (delega scrivibile con `REVIEW_ID` o run ICM). Per gli agent
senza piano la barra è vuota con un trattino (`────────── —`), senza
percentuali inventate e senza una barra di attività alternativa. Un trattino
indica anche che Claude Code non ha ancora fornito contatori. Il 100% indica il
completamento dei checkpoint previsti dal piano. Il pannello aggiorna la vista
in memoria, senza chiamate al modello o nuove registrazioni nel dashboard locale.
Aprilo prima di delegare per seguire anche l’assegnazione del piano.

## Telemetria locale

La raccolta locale parte al primo avvio di Claude Code con Caronte. Dalla root
del worktree usa `/caronte-telemetry-off` per fermarla e `/caronte-telemetry-on`
per riattivarla. Il report
locale distingue blocchi, retry candidati, test mirati e conteggi token
presenti nelle sessioni Claude Code. Vedi [TELEMETRY.md](TELEMETRY.md).

## Contesto e compattazione

| Sessione | Finestra configurata | Turni massimi |
| --- | ---: | ---: |
| Orchestratore | 200.000 token | — |
| Ricerca Haiku | 100.000 token | 5 |
| Decisione Opus | 100.000 token | 6 |
| Implementazione Haiku | 100.000 token | 8 |
| Implementazione Sonnet | 100.000 token | 12 |

L'installer abilita la compattazione e imposta `autoCompactWindow: 200000` in `.claude/settings.local.json`. Allinea eventuali finestre già salvate per modello nello stesso file e conserva le altre impostazioni dei modelli. I 100.000 token dei worker del kit sono il minimo documentato per il loro frontmatter. La finestra è una soglia nativa approssimativa di contesto attivo. La capacità del modello, la riserva di Claude Code, la compattazione in inattività e la dimensione dell'ultimo output possono influire su quando la compattazione viene osservata. La soglia e i turni non sono limiti ai token fatturati. Il kit imposta i 100k sui propri profili. Per altri profili valgono i loro settings e la finestra ereditata.

`CLAUDE_CODE_FORK_SUBAGENT=0` disattiva i fork automatici di conversazione nel progetto. Il coordinatore delega un esito verificabile con scope, fonti, test e condizione di arresto. Raggruppa operazioni che condividono input e verifica per evitare preparazioni duplicate. Usa ricerche mirate e letture per intervallo. Il worker restituisce esito, evidenze e percorsi, salvando i log estesi su disco quando ha i permessi. Se cambia lo scope, usa un worker nuovo con il suo brief. Se il worker raggiunge il limite di turni, usa il risultato parziale e riprendilo solo se la sua cronologia contiene letture che è vantaggioso riusare.

L'hook `PreCompact` per compattazioni automatiche chiede al riepilogo di preservare vincoli, decisioni, verifiche e prossimo passo. Per ICM indica anche di conservare il percorso del manifest e l'ultima fase verificata. L'hook non lancia richieste al modello. Dopo la compattazione, usa il manifest per rileggere lo stato effettivo del run.

Nella tua sessione Headroom, `/autocompact` senza argomenti mostra la finestra della sessione principale e `/context` mostra quanto occupa il contesto. Se la finestra differisce, controlla flag di avvio, impostazioni gestite e variabili. Se presente, `CLAUDE_CODE_AUTO_COMPACT_WINDOW` può prevalere anche sui 100k dei worker. Controlla anche `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, `DISABLE_AUTO_COMPACT` e `DISABLE_COMPACT`. L'installer segnala queste variabili se le vede nel suo processo o nei settings locali/del progetto, senza rimuoverle. Può non vedere quelle aggiunte solo dal wrapper al lancio. Con `claude --debug` puoi cercare `invalid autoCompactWindow` per diagnosticare un valore ignorato.

Riferimenti Anthropic: [finestra automatica](https://code.claude.com/docs/en/model-config#set-the-auto-compact-window), [impostazioni](https://code.claude.com/docs/en/settings-reference#autocompactwindow), [finestra dei subagent](https://code.claude.com/docs/en/sub-agents#frontmatter-reference).

## Uso quotidiano

Scrivi normalmente il lavoro da fare. CLAUDE.md indica al coordinatore come scegliere il profilo e comporre il mandato nel proprio turno.

| Profilo | Scopo | Tool |
|---|---|---|
| ricerca-haiku | Ricerca estesa con ritorno breve | Lettura |
| decisione-opus | Decisione tecnica precisa | Lettura |
| architetto-icm | Scrive la catena ICM (run.json, CONTEXT.md, input) con Opus; default per la catena | Lettura, scrittura solo in .icm del run, `icm.cjs status\|gate` |
| catena-icm | Esegue i check della catena in ordine con Haiku e alimenta la barra della sidebar | Lettura, `icm.cjs status\|gate\|check` |
| implementazione-haiku | Modifica meccanica, scope ristretto e test noto | Lettura, scrittura, Bash/PowerShell |
| implementazione-sonnet | Implementazione circoscritta più articolata | Lettura, scrittura, Bash/PowerShell |

I worker inclusi sono foglie: non aprono altri agenti. La regola del brief e l'hook valgono anche per altri agenti autorizzati a delegare, entro i limiti nativi di Claude Code. Usa il tool shell disponibile nel tuo ambiente; i profili dichiarano Bash e PowerShell. I profili di sviluppo preservano CLAUDE.md e non estendono permessi; l’hook applica il perimetro di scrittura e i test mirati ai tool nativi coperti. Il ricercatore Haiku mantiene `omitClaudeMd: true`, perciò il coordinatore deve fornirgli le regole pertinenti.

Comandi espliciti:

```text
/indaga trova chi modifica il totale dopo lo sconto
/decisione valuta questa modifica al contratto API usando i fatti già raccolti
/implementa correggi il calcolo nei file indicati e verifica il test concordato
```

Questi comandi girano nel coordinatore, che vede la conversazione e prepara il brief; poi usano Agent. Non richiedono all'utente i sei campi. /implementa preferisce Sonnet e seleziona Haiku solo per il caso meccanico definito. Anche i task minimi passano da una delega: il coordinatore non modifica file del progetto (in `.claude/routing/policy.json` `maxEditLines` e `maxEditFiles` valgono 0 sia in `balanced` sia in `strict`).

## Contratto di delega

```text
OBIETTIVO: lavoro circoscritto.
INPUT: percorsi e sezioni pertinenti.
INPUT_FILES: ["src/cart.js", "tests/cart.test.cjs"]
ICM_RUN: .icm/carrello/run.json
ICM_STAGE: 02_codice
ECC_QUERY: fix cart total discount
ECC_TOOLS: ["ecc-tdd-guide"]
RIUSO: nessuno: nessuna funzione nuova da introdurre
FATTI: decisioni, evidenze con fonte, informazioni solo in chat; ipotesi distinte.
VINCOLI: modifica solo src/cart.js; preserva API e lavoro preesistente.
CAPABILITY: write
REVIEW_ID: <id restituito da delivery.cjs plan>
ROUTING: sviluppo
USCITA: diff sul disco, esito e riferimenti essenziali.
VERIFICA: node --test tests/cart.test.cjs; fermati al pass o al blocco motivato.
```

Per un lavoro piccolo, entro le soglie del percorso leggero, sostituisci le righe ICM_RUN e ICM_STAGE con `LAVORO_LEGGERO: <motivo di almeno 20 caratteri>` (vedi «Percorso leggero»). In una delega di scrittura `RIUSO` è obbligatorio: `RIUSO: <percorso>#<simbolo>` per il componente riusato, oppure `RIUSO: nessuno: <motivo di almeno 3 parole>`; le deleghe di sola lettura non lo portano. Se l'indice FastSkillRetrieval non trova nulla scrivi `ECC_TOOLS: []`. Se trova strumenti pertinenti e non ne includi nessuno in ECC_TOOLS, motiva l'esclusione con `FSR_SKIP: <motivo di almeno 20 caratteri>`. Senza indice la delega è respinta: costruiscilo con `/fsr-init-index` e ripetila.

Per input/fatti/vincoli realmente assenti è ammesso `nessuno`. Non è ammesso al posto di obiettivo, uscita o verifica. L'hook rifiuta campi vuoti, duplicati, disordinati, placeholder comuni e blocchi di codice non chiusi. Le etichette dentro blocchi di codice chiusi sono dati letterali. I metadati INPUT_FILES, ICM_RUN, ICM_STAGE, LAVORO_LEGGERO, RIMEDIO, ECC_QUERY, ECC_TOOLS, RIUSO e FSR_SKIP devono stare fuori dai blocchi di codice, su righe proprie dentro INPUT; per i nomi riservati citati come esempio usa un blocco di codice.

Nelle deleghe di scrittura `RIUSO: <percorso>#<simbolo>` oppure `RIUSO: nessuno: <motivo di almeno 3 parole>` dichiara la scelta di riuso: l'hook controlla solo forma, file e simbolo e non valuta la scelta (per correzioni meccaniche, test e documenti basta `RIUSO: nessuno: nessuna funzione nuova`).

`INPUT_FILES` viene controllato sul filesystem. Non elencare output ancora da creare. I riferimenti testuali generici non sono interpretati come percorsi. Le liste supportano file relativi al progetto, anche con spazi e Unicode; i riferimenti esterni richiedono una copia o un riferimento locale appropriato prima della delega.

Il chiamante verifica contenuto e tool nel proprio turno. Lo script non può provare che i fatti siano veri o sufficienti, né scoprire dati della chat omessi. Non aggiunge un modello revisore per ogni brief. La risposta del worker contiene esito, evidenze, controllo effettuato e ostacolo preciso. Riprendi un worker per integrare dati mancanti senza ripetere inutilmente tutta l'indagine.

## Policy di delega e routing dei modelli

`.claude/routing/policy.json` traduce in controlli la scelta del modello. Routing, ICM, RTK e FastSkillRetrieval sono obbligatori: la modalità si imposta nel campo `mode` o con `CARONTE_DELEGATION` (`balanced` di default, `strict` con meno letture per turno e soglie più basse per il percorso leggero; in entrambe il coordinatore non modifica file del progetto), il valore `off` è ignorato e senza il file ogni delega viene respinta.

| Obbligo | Controllo |
|---|---|
| Specialista | `general-purpose`, `claude` (elenco `genericAgents` della policy) e una chiamata senza `subagent_type` sono negati se per la classe esiste uno specialista installato (nomi in `preferred` o `specialists`, entro il tetto di modello) oppure un agent trovato da FSR |
| ICM | Ogni delega di scrittura dichiara `ICM_RUN` e `ICM_STAGE` oppure, entro le soglie del percorso leggero, `LAVORO_LEGGERO`; non insieme. `ICM_SKIP` non è ammesso |
| FastSkillRetrieval | Ogni brief porta in INPUT `ECC_QUERY` (parole chiave inglesi) ed `ECC_TOOLS` con gli strumenti dell'indice FSR; se FSR trova strumenti pertinenti almeno uno va incluso, salvo `FSR_SKIP: <motivo>` di almeno 20 caratteri. Senza indice le deleghe sono respinte |
| RTK | L'hook su Bash e PowerShell riscrive i comandi con RTK anche quando GateGuard è spento o non configurato; `RTK_DISABLED` o un binario irraggiungibile negano il comando. Per l'output esatto usa `rtk proxy <comando>` |

| Controllo | Dove | Effetto |
|---|---|---|
| Classe di lavoro | validatore, `ROUTING: <classe>` in VINCOLI | Ogni classe fissa un tetto di costo (`maxModel`, `maxEffort`), non un elenco di agent: `ricerca` haiku/low, `meccanica` sonnet/low, `sviluppo`, `regressione`, `build`, `revisione` sonnet, `decisione` opus. `preferred` indica il ripiego quando nessuno specialista installato corrisponde |
| Modello ed effort | validatore, campi `model`/`effort` della chiamata Agent | Modello effettivo: `model` della chiamata, poi frontmatter dell'agent (progetto, `~/.claude/agents`, plugin in `installed_plugins.json`), poi `CLAUDE_CODE_SUBAGENT_MODEL`, poi `inheritedModel`. Superare il tetto della classe o il frontmatter richiede `ESCALATION:` con il tentativo precedente e la nuova evidenza, oppure una ricevuta check ICM fallita della fase |
| Limiti di scrittura | validatore e piano `REVIEW_ID` | `writeLimits`: un worker Haiku accetta al massimo 2 file e richiede un test mirato |
| Agenti installati | validatore, `node .claude/routing/policy.cjs` | Tutti richiamabili. Il comando elenca ogni agent con modello, origine e classi ammesse. Explore del kit gira su Haiku; general-purpose e Plan ereditano `CLAUDE_CODE_SUBAGENT_MODEL` (sonnet nelle impostazioni di esempio) |
| Fasi ICM | validatore | `profile` e `class` della fase vincolano la delega, il piano resta negli `outputs` della fase, ogni scrittura richiede `ICM_RUN` e `ICM_STAGE` oppure, entro le soglie del percorso leggero, `LAVORO_LEGGERO` |
| Soglie del coordinatore | hook `coordinator-budget.cjs` | Per turno: nessuna modifica diretta in entrambe le modalità (si delega sempre, anche i compiti semplici); 25 letture in `balanced`, 10 in `strict`. Le letture si azzerano dopo ogni delega; in `balanced` una procedura ECC nativa digitata dall'utente meno di 30 minuti prima le sospende (una Skill chiamata dal modello non la apre). Le scritture esentano solo i file di controllo (`.icm/`, `.git/`, `.claude/routing/`, `.claude/hooks/`, `.claude/settings*`); le letture esentano anche `.claude/` e i Markdown |
| Controllo di fine turno | hook `coordinator-stop.cjs` (UserPromptSubmit, PostToolUse Agent/Task, Stop) | Salva a ogni prompt e dopo ogni delega un albero Git del worktree. Allo Stop confronta lo stato attuale: se il coordinatore ha cambiato file non esenti oltre le soglie (anche con `sed -i`, `node` o redirezioni di shell), riapre il turno una volta con l'elenco dei file. Le modifiche dei worker non contano perché la baseline si aggiorna dopo la delega. Non vede i file fuori dal repository; un errore interno non blocca |
| Suggerimento | hook `suggest-skills.cjs` | A ogni prompt propone classe e profilo, segnala il lavoro ampio da organizzare in un run ICM e la prossima fase di ogni run aperto, anche senza indice FastSkillRetrieval |

I worker di sviluppo sono per default subagent Sonnet 5.5 con effort medium (implementazione-sonnet o ecc-tdd-guide) e lavorano dentro una fase della catena ICM, salvo un lavoro leggero entro le soglie del percorso leggero. Haiku resta per i casi meccanici già previsti, Opus per architettura e decisioni. Dopo ogni consegna che modifica codice l'orchestratore esegue sempre crapper e mutator sui file di codice del piano (`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`, test command con i soli test mirati); un mutator non eseguito lascia aperto il controllo di qualità.

Lo stato delle soglie è in `<gitdir>/caronte-routing/`, per sessione, e scade dopo tre giorni. Gli errori interni dell'hook delle soglie non bloccano mai. I rifiuti finiscono in telemetria come `routing_policy` e `coordinator_budget`. Le parole chiave delle classi, i limiti e le soglie si adattano al progetto modificando `policy.json`.

## Criteri legati ai test

Un criterio del piano può nominare i test che lo provano: `tests:["file#nome"]` con `expect` `red-green`, `green-green` o `green`. In alternativa `untestable` con il motivo. Quando i test sono verdi, `check` li esegue una volta su una copia del progetto con i file del piano come all'inizio. Un test già verde alla baseline non prova un difetto: il criterio risulta non soddisfatto e `review` dà `blocked`. Per questi criteri conta lo stato calcolato da Caronte, non il resoconto del worker. Dettaglio in `.claude/routing/CONSEGNA.md`.

## Requisiti con versione

Un requisito è un file in `docs/requisiti/` con i criteri a riga singola (`- AC-01: ...`). Ogni criterio accettato ha un digest: se il testo cambia, l'accettazione non vale più. Formato completo: `docs/requisiti/README.md`.

Esempio:

1. Il piano cita il file e gli ID: `delivery.cjs plan` con `requirement: "docs/requisiti/criteri-legati-ai-test.md"` e `criteria` con `AC-01`.
2. Dopo una review provata: `node .claude/routing/requirements.cjs accept <REVIEW_ID>`. Stampa le righe da incollare sotto `## Accettazioni`; le incolla una delega.
3. Controllo: `node .claude/routing/requirements.cjs status`. Esce 0 se è tutto a posto, 1 con errori o criteri da rivalutare. Se cambi il testo di un criterio, aumenta `revision`.

## Percorso leggero

Nei progetti installati è attivo per default. Si spegne con `CARONTE_LIGHT=off` o con `lightPath.enabled=false`; nel repository sorgente di Caronte lo spegne `.claude/settings.json`, che non viene distribuito. La catena ICM resta sempre ammessa.

Per un lavoro piccolo, al posto di ICM_RUN e ICM_STAGE scrivi in INPUT `LAVORO_LEGGERO: <motivo>`. Il motivo deve avere almeno 20 caratteri. Serve anche un piano `delivery.cjs plan` con REVIEW_ID, almeno un test mirato e i criteri di accettazione. Le soglie (numero di file e di file di codice per `balanced` e `strict`) e i percorsi sensibili sono in `.claude/routing/policy.json`, chiave `lightPath`. Oltre le soglie, su un percorso sensibile o con un OBIETTIVO ampio, il gate chiede una catena ICM.

Un piano che contiene codice richiede crapper, dryer e mutator in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`), test node, vitest o jest (uno solo per piano) e codice con estensione `.js`, `.cjs`, `.mjs`, `.jsx`, `.ts`, `.tsx`, `.mts` o `.cts`; altrimenti è negato. Un piano di sola documentazione passa anche senza questi tool.

Debito di qualità: un lavoro leggero che lascia un file di codice diverso dalla baseline apre un debito. Finché resta aperto, la delega di scrittura successiva è negata. Lo stato si vede con `node .claude/routing/light-path.cjs status`. Per chiuderlo:

1. `node .claude/routing/quality-receipt.cjs review --plan <id>`;
2. `node tools/ub-quality/ub-quality.cjs --run --receipt <git-dir>/claude-routing-work/<id>/quality --test-command "node --test <test>" <file>`, dove `<git-dir>` è l'output di `git rev-parse --absolute-git-dir`: il comando scrive `quality.json`, che il check legge;
3. `node .claude/routing/quality-receipt.cjs check --plan <id>`;
4. `node .claude/routing/light-path.cjs close <id>`.

TypeScript: con `node --test` serve Node 22.6 o successivo e i file `.tsx` non sono eseguibili. Con vitest o jest usa il comando esatto della skill ub-mode. Se c'è `tsconfig.json` la ricevuta controlla anche i tipi con il `tsc` del progetto.

Python: i test si lanciano con `python -m pytest -p no:cacheprovider <file>`. Pytest e coverage sono dipendenze del progetto: Caronte non li installa e usa `.venv` o `venv` se esiste. Con pytest si tengono sempre tutti i test del piano. Il percorso leggero ammette pytest e i file `.py`. Nella ricevuta di qualità i problemi si leggono in `lintPython` e i dati dei test in `python`.

Java (Maven): con ub-quality i test si indicano con `--test-command "mvn test <file src/test/java/...>"`; Caronte lo traduce nel comando Maven vero, con `-Dtest` e il nome della classe. Se la radice del progetto contiene il wrapper `mvnw` si usa quello. Maven lavora offline (`-o`): le dipendenze devono essere già in `~/.m2`, quindi lancia una volta `mvn -B test` nel progetto. La copertura è quella di JaCoCo 0.8.12 e non richiede modifiche al `pom.xml`. Prima di modificare il codice lancia `node tools/static-analysis/lint.cjs scan` con le classi compilate (`mvn -B -o test-compile`): SpotBugs 4.10.5 legge le classi e non i sorgenti, e si installa con `node tools/static-analysis/lint-tools.cjs install spotbugs`. Il percorso leggero ammette i file `.java` di un solo modulo; una modifica a `pom.xml` o a più moduli passa dalla catena ICM. La ricevuta controlla che i test siano davvero eseguiti, con un report Surefire nuovo, e riporta i problemi in `lintJava` e i dati di Java in `java`. Il mutator è più lento (circa 5 secondi per mutante) e usa al massimo 2 worker. Vale solo Maven, non Gradle.

Analisi statica: `node tools/static-analysis/lint-tools.cjs install` installa ESLint fuori dal repository, `node tools/static-analysis/lint.cjs scan` controlla tutto il codice e scrive l'elenco dei problemi esistenti, `node tools/static-analysis/lint.cjs check <file>` segnala solo quelli nuovi. Con `ub-quality --receipt` un problema nuovo nei file del piano blocca il giro prima di copertura e mutator; i vecchi non bloccano ma vanno corretti nella stessa fase o citati nell'handoff. Eccezioni motivate in `.caronte/lint/eslint-exceptions.json`. Se lo strumento manca il giro si ferma: lancia il comando di installazione. A inizio sessione Caronte mostra un avviso solo se l'elenco dei problemi esistenti cresce o se cambiano le regole. Per correggerli lancia `/correggi-lint`: lavora a piccoli gruppi, con test e commit separati, e parte solo se lo chiedi. Senza il comando, i problemi si correggono quando uno sviluppo tocca quei file. Per Python vale lo stesso con Ruff 0.16.9, che si installa con `node tools/static-analysis/lint-tools.cjs install ruff`. Per Java vale SpotBugs 4.10.5. I tre analizzatori hanno elenchi separati: `ruff-baseline.json` e `ruff-exceptions.json` per Ruff, `spotbugs-baseline.json` e `spotbugs-exceptions.json` per SpotBugs.

In alternativa apri un rimedio con `RIMEDIO: <id>` in INPUT. Dopo il check di una fase ICM di rimedio lancia `node .claude/routing/light-path.cjs settle <id>`. La procedura completa è in [.claude/routing/CONSEGNA.md](.claude/routing/CONSEGNA.md).

## Copertura reale

Il validatore delle deleghe della tabella si applica a ogni Agent/Task del
thread principale e alle sotto-deleghe dei worker gestiti dal kit. In
modalità ECC completo restano esenti solo i flussi ECC nativi indicati sotto.

| Superficie | Comportamento |
|---|---|
| Agent/Task dal principale | Validazione del brief prima dell'avvio |
| Agent/Task da un subagent | Stesso validatore se gli hook di progetto sono attivi |
| /indaga, /decisione, /implementa del kit | Preparazione nel coordinatore, poi Agent validato |
| SubagentStart, anche con CLAUDE.md omesso | Promemoria breve del protocollo, senza chiamata LLM aggiuntiva |
| Explore, Plan e agent dei plugin | Ammessi entro il tetto di modello della classe, con brief completo |
| general-purpose e claude | Negati se esiste uno specialista per la classe; altrimenti come sopra |
| Flussi ECC nativi | Senza brief Caronte solo entro 30 minuti da una procedura `/ecc:` avviata nel thread principale o come sotto-deleghe di un agent ECC nativo |
| Letture e modifiche dirette del coordinatore | Soglie per turno dell'hook coordinator-budget |
| TaskCreated e TaskCompleted con marcatore `[ICM:<run.json>/<fase>]` | Hook `icm-task.cjs`: la creazione è bloccata (exit 2) se run o fase non esistono, il completamento se la fase non ha una ricevuta valida. Senza marcatore o con errori interni di lettura consente |
| SendMessage/ripresa di agente esistente | Procedura di delta nelle istruzioni; nessun controllo sintattico del messaggio |
| Fork manuali, skill di terze parti con context: fork, team e processi CLI separati | Non hanno copertura pre-avvio completa da questo validatore; non usarli come alternative ai comandi del kit per deleghe controllate |
| Hook disabilitati/policy che li escludono | Nessuna garanzia tecnica del validatore |

SubagentStart propaga istruzioni: non valida il prompt prima dell'avvio. Nessun kit basato solo su questi hook può attestare la completezza di ogni possibile superficie esterna. Il validatore non sceglie il modello al posto del coordinatore: con la policy attiva verifica che profilo, classe dichiarata ed eventuale escalation siano coerenti, e le soglie del coordinatore rendono la delega la via ordinaria per il lavoro non banale. La classificazione automatica del prompt resta un suggerimento.

## ICM e controllo della ripresa

Per un lavoro singolo salva un handoff minimo. Per fasi dipendenti ricorrenti usa contratti e manifest seguendo [.claude/routing/ICM.md](.claude/routing/ICM.md). Il comando status identifica risultati mancanti, falliti o obsoleti. Il comando check esegue la verifica dichiarata e registra hash, esito e log. Il gate blocca le fasi che dipendono da ricevute non più valide.

Nelle deleghe ICM includi ICM_RUN e ICM_STAGE in INPUT: il gate viene allora eseguito automaticamente dall'hook. Nel thread principale la procedura richiede gli stessi comandi; non viene intercettata ogni operazione di scrittura. L'adattamento delle ricevute centralizzate per run è documentato in ICM.md.

Cambiare contratto non svuota la cronologia. Mantieni il contesto caldo quando utile; usa un worker isolato per una fase autonoma verbosa. Per riprese lunghe salva l'handoff e ricostruisci da file. Non creare un subagent per ogni microfase.

Per controllare i link nascosti usa esplicitamente `python .claude/skills/icm-architect/scripts/links.py .icm`. Lo script originale ICM non è stato alterato.

## Autopilota ICM

L'autopilota fa avanzare da solo le fasi di un run ICM già approvato.

1. Il coordinatore esegue `node .claude/routing/autopilot.cjs fingerprint <manifest>` e mostra in chat l'impronta e la riga di approvazione.
2. Per avviarlo incolli `autopilota approva <manifest> <impronta8>` come unico contenuto del prompt. Solo tu puoi approvare: il coordinatore non lo fa al tuo posto.
3. `autopilota stato` mostra lo stato e `autopilota stop` lo ferma.

Un prompt qualsiasi che scrivi mentre l'autopilota è attivo o in attesa (stato `on` o `waiting`) lo mette in pausa.

Si ferma da solo quando:

- serve una tua scelta;
- un controllo fallisce per la seconda volta;
- non ci sono progressi;
- il manifest cambia;
- raggiunge un limite: 24 ore, oppure 3.000.000 di token del solo coordinatore.

Nessuna fase di codice si chiude senza una ricevuta di qualità valida. È stato provato con eventi simulati, non ancora in una sessione Claude reale. La guida completa è [docs/Caronte_Autopilota.md](docs/Caronte_Autopilota.md).

## PTC locale

Il runner `tools/ptc-local/ptc-local.cjs` esegue un piano JSON di sole letture e aggregazioni sul repository e restituisce solo il risultato finale.

Via MCP (`mcp__ptc__ptc_run`) usalo solo da un agent di sola lettura senza Bash (ricerca-haiku, Explore, decisione-opus, reviewer ECC), e solo per tre operazioni:

- `icm_summary`: stato di un run ICM;
- `file_stats`: byte e righe di più file;
- `multi_grep`: conteggio di più stringhe o regex su più file.

Solo in quel caso la misura mostra un risparmio, dovuto in gran parte alle risposte corrette in più. Con Bash libero non c'è risparmio misurato. Per un lookup singolo e per leggere e capire il codice si usano gli strumenti nativi (Read, Grep, Glob). Nessuna soglia numerica. I dettagli sono in `docs/Caronte_PTC_Benchmark.md`.

`ptc_run` valida il piano internamente, quindi `ptc_validate` non va chiamato prima (resta per debug). Il server MCP `ptc` (`mcp__ptc__ptc_run`, `ptc_validate`) è registrato di default da install e update (opt-out con `CARONTE_PTC_MCP=off`); `ptc_run` è negato sempre al coordinatore (`ptc_scope`): deve delegare a ricerca-haiku o usare Read, Grep, Glob. Tra i subagent lo usano solo gli agent di sola lettura senza Bash in un'allowlist per nome; è negato a implementazione-haiku, implementazione-sonnet, ecc-tdd-guide, ecc-build-error-resolver, ecc-java-build-resolver, ricerca-web-haiku e agli agent sconosciuti (limite noto: anche un agent utente senza Bash), e in isolamento strict a tutti i worker. Il server MCP rifiuta con `E_SCOPE` le altre ricette e i piani liberi, che restano nel runner via Bash con RTK (debug e banchi di misura); il runner via Bash costa 1 lettura al coordinatore. La PTC dell'API Anthropic resta opt-in: richiede chiave, rete e un costo separato, e gira in un container ospitato senza ZDR. L'installer e l'aggiornamento da revisione Git distribuiscono la cartella `tools/ptc-local/` insieme alla skill `ptc-locale`, che descrive quando e come usarlo.

```
node tools/ptc-local/ptc-local.cjs <piano.json|->
node tools/ptc-local/ptc-local.cjs --validate <piano.json|->
node tools/ptc-local/ptc-local.cjs --expect <hash> <piano.json|->
```

`--validate` controlla il piano senza eseguire chiamate; `--expect <hash>` riesegue il piano e fallisce con E_EXPECT se l'hash dell'output differisce, così verifica il determinismo. Un'invocazione costa 1 lettura di budget per invocazione, qualunque sia il numero di chiamate interne. La grammatica v2 aggiunge il passo `values` (array letterale, 0 chiamate) e l'operazione `concat` (unisce liste e scalari), per esempio per lo stato di più run con `values` + `each` + `icmStatus`. Per misurare i token fatturati di un compito usa `tools/ptc-local/token-usage.cjs <transcript.jsonl>`; nella misura v2 (3 compiti, una sola esecuzione, senza il costo di scrittura del piano) la riduzione mediana è 63,8% sui byte e 82,9% sui token fatturati, e lo stato di più run costa 1 lettura invece di 24. Il benchmark successivo in sessioni reali non ha trovato un punto di pareggio e non giustifica la PTC di default: da qui la regola limitata alle tre operazioni. Una cartella `tools/ptc-local/` già presente e diversa nel progetto è un conflitto, non una migrazione. Ricette, interruttori (`CARONTE_PTC_MCP`, `CARONTE_PTC_TELEMETRY`, `CARONTE_PTC_HANDLES`, `CARONTE_PTC_CACHE`) e recupero sono in `docs/Caronte_PTC_Ricette.md`. Fixture, report e file `.jsonl`/`.log` generati sotto `tools/ptc-local/` non vengono distribuiti.

## Verifiche e limiti della consegna

I test inclusi esercitano parser, metadati, hook tramite stdin, invalidazione delle dipendenze, log, esiti falliti, timeout, ripresa in processo nuovo e installer. Leggi [VERIFICA.md](VERIFICA.md) per l'esito della versione consegnata. Non equivalgono a una sessione Claude Code autenticata o a una prova del comportamento del modello.

Sul tuo PC completa questi controlli:

1. /indaga con una richiesta normale: osserva Agent, il modello scelto e il mandato generato.
2. Chiedi un Agent di prova con un campo mancante: deve essere respinto; con un brief completo deve partire.
3. Esegui una piccola modifica con test e controlla diff ed esito reale del worker.
4. Per un run ICM approva la prima fase, cambia un input e accerta che la successiva sia bloccata. Riavvia Claude e ricostruisci lo stato da status.
5. Confronta task equivalenti con la tua baseline. Conta anche retry, tutti i subagent e cache. Nessuna percentuale di risparmio del kit è ancora dimostrata.

Fonti tecniche: [hook](https://code.claude.com/docs/en/hooks), [subagent](https://code.claude.com/docs/en/sub-agents), [skill](https://code.claude.com/docs/en/skills), [modelli](https://code.claude.com/docs/en/model-config).

## Isolamento opzionale (opt-in)

L'isolamento del lavoro delegato non è attivo di default. Lo attivi con `caronte isolate enable --backend sandlock|mxc` e lo disattivi con `caronte isolate disable`; `caronte isolate status` mostra lo stato. `install-project` e `update` non lo attivano mai. Il confinamento reale è attestato solo per MXC ProcessContainer su un host Windows build 26200; Windows Sandbox e il canale Claude reale non sono attestati; Sandlock è attestato solo su un host WSL2 con kernel 6.18 e richiede kernel Linux >= 6.12 (Landlock ABI v6+), altrimenti il probe lo blocca, e il backend simulato `fake` non prova alcun confinamento. Enforcing sui worker: in modalità isolata l'hook PreToolUse applica default-deny ai subagent (senza piano scrivibile niente Bash/PowerShell, scritture MCP o web, e i percorsi di segreti non sono leggibili) e la copia del progetto esclude i segreti. Rete: negata di default; esiste una fase `install` opt-in con rete limitata tramite `caronte isolate enable --net-allow host:porta` (solo Sandlock, con `--ignore-scripts`). L'isolamento resta opt-in, mai di default. Vedi il [dossier di accettazione](docs/Caronte_Dossier_Accettazione_Isolamento.md).

**Avviso.** Con ECC completo e isolamento spento, alla prima delega della sessione verso un subagent non di Caronte e senza piano, Caronte mostra un invito ad attivare l'isolamento. Il messaggio compare una volta per sessione e non blocca la delega.

**Programmi da installare a parte.** Caronte non installa Sandlock né MXC. Su Linux serve Sandlock con kernel 6.12 o successivo. MXC è il progetto Microsoft `microsoft/mxc`: Caronte cerca `wxc-exec.exe` nel PATH, che non fa parte di Windows. Con `--backend mxc` ogni esecuzione risponde `run-non-attestato`, quindi i test delle consegne in isolamento non partono. Su Windows usa Caronte in WSL2 con Sandlock, finché la issue 25 non è chiusa.

Rollback: `caronte isolate disable` rimuove solo le variabili `CARONTE_ISOLATION*`; il test `tests/isolation-rollback.test.cjs` verifica che `.claude/settings.local.json` torni identico byte a byte (se era già nella forma JSON a 2 spazi del CLI).
