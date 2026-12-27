<div align="center">

# Caronte

**Orchestrazione multi-agente per Claude Code**

**[Visita il sito di Caronte](https://manuel-albanesee.github.io/Caronte/it.html)** · [Prova la demo interattiva](https://manuel-albanesee.github.io/Caronte/it.html#demo)

[Routing](#routing-dei-modelli) · [Context engineering](#context-engineering) · [Verifica](#verifica-e-ripresa) · [Isolamento](#isolamento-degli-agenti) · [Osservabilità](#osservabilità) · [Installazione](#installazione) · [English](README.md)

</div>

Caronte aggiunge a Claude Code un **agent harness**, un insieme di regole e controlli che configuri per progetto. Tu descrivi la modifica. Un coordinatore distribuisce il lavoro tra specialisti, sceglie modelli e strumenti e verifica le patch con Git e i risultati dei test. Gli hook applicano le regole quando parte un agente o viene invocato uno strumento.

> Una modifica al parser blocca la build in CI. Serve davvero il modello più costoso per leggere tutto il log, trovare il test fallito, scrivere la correzione e poi revisionare la propria patch?

## Routing dei modelli

La [policy di routing](.claude/routing/policy.json) stabilisce un **modello massimo** per ogni tipo di attività. Per il problema di build, il coordinatore potrebbe dividere il lavoro così.

| Incarico | Compito dello specialista | Modello massimo |
| --- | --- | --- |
| Ricerca | Individuare il ritorno a capo finale che causa l’errore, in sola lettura. | Haiku |
| Sviluppo | Correggere il parser e aggiungere un test di regressione. | Sonnet |
| Revisione indipendente | Verificare se la patch elimina anche spazi significativi. | Sonnet |
| Decisione architetturale | Valutare se cambiare il contratto di input per tutti i client. | Opus |

L’ultima decisione serve solo se la correzione cambia il contratto. Il coordinatore può scegliere un modello meno costoso e deve motivare eventuali eccezioni al limite. Prima della delega, un hook verifica che il mandato specifichi obiettivo, dati disponibili, vincoli, risultato atteso e modalità di verifica.

## Context engineering

**Skill retrieval e MCP.** [FastSkillRetrieval](https://github.com/manuel-albanesee/FastSkillRetrieval) indicizza in locale skill, agenti e comandi installati. Una ricerca BM25 seleziona dal catalogo ECC i candidati pertinenti. Tramite il server MCP `fsr`, l’agente può esaminare un risultato e caricarne le istruzioni quando servono. Il catalogo completo resta fuori dal prompt.

**Budget di token.** Headroom gestisce il contesto come proxy di Claude Code. RTK filtra l’output della shell e Caronte può ridurre ulteriormente i log di build e test. Il kit limita anche i turni in base al ruolo. Il profilo di ricerca ne ha cinque, quello di implementazione con Sonnet dodici.

**PTC locale di default.** Per un lookup singolo usa gli strumenti nativi (Read, Grep, Glob); quando un singolo Read o Grep non basta, gli agent di sola lettura senza Bash (ricerca-haiku, Explore, decisione-opus, reviewer ECC) possono usare il server MCP locale `ptc` (`mcp__ptc__ptc_run`) solo per tre ricette: `icm_summary`, `file_stats` e `multi_grep`. Nel contesto entra solo il risultato finale. Il server rifiuta con `E_SCOPE` le altre ricette e i piani liberi, che restano nel CLI (debug e banchi di misura). Il coordinatore non usa `ptc_run` (negato, `ptc_scope`): delega l'aggregazione a ricerca-haiku o usa gli strumenti nativi. Gli agent con Bash e quelli sconosciuti sono negati. Nessuna soglia numerica (il benchmark A/B non ha mostrato risparmio di token); `ptc_run` valida internamente, quindi `ptc_validate` non serve prima. Install e update lo registrano di default; con `CARONTE_PTC_MCP=off` lo disattivi. La PTC dell’API Anthropic resta opt-in. Ricette e interruttori: [docs/Caronte_PTC_Ricette.md](docs/Caronte_PTC_Ricette.md).

## Verifica e ripresa

**E se l’agente modifica il parser dopo aver superato il test?** Caronte salva un’impronta dei file dichiarati e degli input del test. Se uno di questi cambia, la ricevuta perde validità. Il coordinatore deve ottenere un nuovo risultato per la patch in revisione.

1. **Prima delle modifiche**, il coordinatore salva lo stato dei file, comprese le modifiche senza commit, lasciando intatto lo staging di Git.
2. **Durante lo sviluppo**, un solo agente alla volta scrive nel worktree ed esegue i test mirati previsti dal piano.
3. **In revisione**, il coordinatore legge il diff effettivo, comprese le asserzioni dei test, e verifica la ricevuta prima di eseguire la suite completa.

**Attività su più sessioni.** [ICM](.claude/routing/ICM.md) registra in un manifest gli input, gli output e le verifiche di ogni fase. Dopo un’interruzione, una nuova sessione può stabilire quali controlli sono ancora validi e da dove ripartire. Claude Code blocca il completamento delle attività collegate finché la fase corrispondente non ha una ricevuta valida.

## Isolamento degli agenti

**GateGuard** controlla il comando Bash originale prima che RTK lo riscriva. Gli specialisti in sola lettura possono esaminare una patch senza modificarla. Per separare ulteriormente i processi, Caronte supporta sandbox opzionali con Sandlock su Linux e MXC su Windows. In modalità isolata l’accesso alla rete è negato per impostazione predefinita.

**Permessi RTK.** Con RTK configurato, l'installazione aggiunge a `.claude/settings.local.json` 20 regole minime: lettura Git e `delivery.cjs plan|review|handoff` senza richiesta, `apply` e i comandi Git con `--output`, che scrivono file, con richiesta. Le regole proprie dell'utente non cambiano e quelle del kit si tolgono se RTK non è più configurato.

**L’isolamento dei subagenti è disattivato per impostazione predefinita.** Controlla lo stato con `caronte isolate status`. Consulta le [configurazioni verificate e i limiti](docs/Caronte_Dossier_Accettazione_Isolamento.md) prima di attivarlo. Con ECC completo, Caronte ti avvisa una volta per sessione quando deleghi senza piano a un subagent che non è suo: non blocca nulla e ti invita ad attivare l'isolamento. Su Windows usa Caronte in WSL2 con Sandlock: il backend MXC non esegue ancora le consegne in isolamento.

## Osservabilità

Con `/caronte-panel` in Claude Code puoi seguire i subagenti attivi, l’avanzamento e i costi stimati. La dashboard locale confronta le dimensioni dei log di build e test prima e dopo il filtro. Puoi così misurare quanto testo dei log arriva al modello nel tuo progetto.

<details>
<summary>Mostra il pannello dei subagenti con attività, token e costi stimati</summary>

![Attività dei subagenti e totali del progetto](docs/images/caronte-subagent-panel.png)

</details>

## Installazione

Servono Git, Node.js 22+ con npm, Claude Code 2.1.327+ e Python 3.13. Su Windows, se manca RTK, il programma di installazione usa WinGet.

**1. Collega la CLI una volta sola.** Conserva il clone. Il comando continuerà a puntare a questa cartella.

```sh
git clone https://github.com/manuel-albanesee/Caronte.git
cd Caronte
npm link
```

**2. Apri un terminale nella cartella principale del progetto su cui vuoi lavorare.** Controlla l’anteprima delle modifiche, installa il kit e verifica il risultato.

```sh
caronte install-project --dry-run
caronte install-project
caronte install-project --verify
```

Cerca `"verified": true` nel riepilogo JSON. Se trovi `false`, controlla il campo `changed` e le voci relative a Headroom, FSR, RTK, TLA+ e Z3 (`formal`). Risolvi gli eventuali errori, poi ripeti installazione e verifica.

**3. Avvia Claude Code dallo stesso progetto.**

```sh
caronte start
```

Durante la prima sessione Caronte costruisce in background l’indice di ricerca locale. Potrebbe richiedere qualche minuto.

## Impostazioni del progetto

**La telemetria locale è attiva per impostazione predefinita.** Usa `/caronte-telemetry-off` in Claude Code per disattivarla nel worktree corrente e `/caronte-telemetry-on` per riattivarla. Per consultare i consumi esegui `node .claude/routing/telemetry.cjs dashboard` dalla cartella principale del progetto.

**File del progetto.** L’installazione configura Claude Code in `.claude/` e registra il server MCP `fsr` in `.mcp.json`. Gli strumenti di lettura di FSR funzionano senza conferma. Quelli di gestione la richiedono. I dati locali delle dipendenze restano in `.caronte/`, esclusa da Git.

## Aggiornamenti

Esegui `git pull --ff-only` nel **clone di Caronte**. Al successivo `caronte start` il progetto installerà la nuova revisione. Per applicarla subito e aggiornare anche le dipendenze gestite, chiudi le sessioni attive ed esegui `caronte update` nel **progetto di lavoro**.

Per tornare a com’erano i file prima dell’ultima installazione esegui `caronte rollback` nel progetto; con `--dry-run` vedi prima cosa cambierebbe. Codici e limiti sono in [Controlli formali](docs/Caronte_Formale.md).

## Documentazione

- [Guida utente](GUIDA.md) · [Panoramica tecnica](TECHNICAL.md) · [Dipendenze](DIPENDENZE.md)
- [Consegna e revisione](.claude/routing/CONSEGNA.md) · [Telemetria](TELEMETRY.md) · [Verifiche eseguite](VERIFICA.md)

## Licenza

La [Caronte Source-Available License v2.0](LICENSE) consente sviluppo, test, build e CI/CD per progetti privati e commerciali con attribuzione. Per usare Caronte come componente operativo di un prodotto o servizio a pagamento serve una licenza commerciale scritta separata di [Manuel Albanese](https://github.com/manuel-albanesee). Consulta le [licenze di terze parti](NOTICE.md).

> Developed with [Caronte](https://github.com/manuel-albanesee/Caronte) by Manuel Albanese (@manuel-albanesee).
