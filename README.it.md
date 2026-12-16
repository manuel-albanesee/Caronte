<div align="center">

# Caronte

**Coordina i subagenti di Claude Code e verifica le modifiche con Git e i risultati dei test.**

[Installazione](#installazione) · [Esempio](#esempio) · [Documentazione](#documentazione) · [English](README.md)

</div>

Un subagente corregge un parser, esegue il test e poi modifica di nuovo il parser. Quel test superato è ancora valido?

Caronte registra i file inclusi nella verifica e salva un’impronta del loro contenuto. Se uno di quei file cambia, il coordinatore deve ottenere un nuovo risultato prima di accettare il lavoro. Puoi esaminare la patch separatamente dalle modifiche che avevi già fatto.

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

Cerca `"verified": true` nel riepilogo JSON. Se trovi `false`, controlla il campo `changed` e le voci relative a Headroom, FSR e RTK. Risolvi gli eventuali errori, poi ripeti installazione e verifica.

**3. Avvia Claude Code dallo stesso progetto.**

```sh
caronte start
```

Durante la prima sessione Caronte costruisce in background l’indice di ricerca locale. Potrebbe richiedere qualche minuto.

## Esempio

In un progetto TypeScript con Vitest puoi provare una richiesta come questa.

> Modifica `src/parser.ts` per accettare un ritorno a capo finale. Aggiungi un test di regressione in `tests/parser.test.ts`. Mantieni invariata l’API pubblica e mostrami il diff e l’esito del test.

| Fase | Cosa succede |
| --- | --- |
| Piano | Il coordinatore salva lo stato dei due file, incluse le modifiche senza commit. Lo staging di Git resta intatto. |
| Delega | Un hook controlla le istruzioni, lo specialista e il modello scelto. Nel worktree il coordinatore assegna le modifiche a un solo agente alla volta. |
| Test | L’agente esegue il test mirato con Vitest. La ricevuta include le impronte dei file dichiarati e degli eventuali input aggiuntivi, come `vitest.config.ts`. |
| Revisione | Il coordinatore esamina il diff, comprese le modifiche al test, e confronta la ricevuta con i file attuali prima di eseguire la suite completa. |

**La revisione resta essenziale.** Una ricevuta valida indica su quali input è stato eseguito il test. Leggi l’asserzione per capire se verifica il valore restituito dal parser o si limita a controllare che non ci siano eccezioni.

## Durante una sessione

- **Scelta del modello.** [FastSkillRetrieval](https://github.com/manuel-albanesee/FastSkillRetrieval) cerca skill, agenti e comandi in un indice locale. Il coordinatore sceglie uno specialista tra i risultati. Le regole del progetto fissano un limite al modello per tipo di attività e richiedono una motivazione per superarlo.
- **Contesto.** Caronte avvia Claude Code tramite Headroom. RTK filtra l’output della shell prima che arrivi in chat. ECC fornisce i profili degli specialisti e GateGuard controlla le operazioni sensibili.
- **Ripresa.** Caronte suddivide il lavoro in [fasi ICM](.claude/routing/ICM.md). Dopo un’interruzione, la nuova sessione può usare le verifiche salvate per capire da dove ripartire.

<details>
<summary>Mostra il pannello dei subagenti con attività, token e costi stimati</summary>

![Attività dei subagenti e totali del progetto](docs/images/caronte-subagent-panel.png)

</details>

## Impostazioni del progetto

**La telemetria locale è attiva per impostazione predefinita.** Usa `/caronte-telemetry-off` in Claude Code per disattivarla nel worktree corrente e `/caronte-telemetry-on` per riattivarla. Per consultare i consumi esegui `node .claude/routing/telemetry.cjs dashboard` dalla cartella principale del progetto.

**L’isolamento dei subagenti è disattivato per impostazione predefinita.** Controlla lo stato con `caronte isolate status`. Il supporto per Sandlock su Linux e MXC su Windows dipende dal sistema. Consulta le [configurazioni verificate e i limiti](docs/Caronte_Dossier_Accettazione_Isolamento.md) prima di attivarlo.

**File del progetto.** L’installazione configura Claude Code in `.claude/` e registra il server MCP `fsr` in `.mcp.json`. Gli strumenti di lettura di FSR funzionano senza conferma. Quelli di gestione la richiedono. I dati locali delle dipendenze restano in `.caronte/`, esclusa da Git.

## Aggiornamenti

Esegui `git pull --ff-only` nel **clone di Caronte**. Al successivo `caronte start` il progetto installerà la nuova revisione. Per applicarla subito e aggiornare anche le dipendenze gestite, chiudi le sessioni attive ed esegui `caronte update` nel **progetto di lavoro**.

## Documentazione

- [Guida utente](GUIDA.md) · [Panoramica tecnica](TECHNICAL.md) · [Dipendenze](DIPENDENZE.md)
- [Consegna e revisione](.claude/routing/CONSEGNA.md) · [Telemetria](TELEMETRY.md) · [Verifiche eseguite](VERIFICA.md)

## Licenza

La [Caronte Source-Available License v2.0](LICENSE) consente sviluppo, test, build e CI/CD per progetti privati e commerciali con attribuzione. Per usare Caronte come componente operativo di un prodotto o servizio a pagamento serve una licenza commerciale scritta separata di [Manuel Albanese](https://github.com/manuel-albanesee). Consulta le [licenze di terze parti](NOTICE.md).

> Developed with [Caronte](https://github.com/manuel-albanesee/Caronte) by Manuel Albanese (@manuel-albanesee).
