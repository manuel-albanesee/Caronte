# 00 · Caronte Software Factory · Guida all’implementazione

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

## Da dove partire

**Primo traguardo consigliato** — dimostrare che due invii concorrenti del pagamento dello stesso ordine producono una sola registrazione, anche quando il supervisore viene riavviato. È un caso dimostrativo ispirato a SaliceSocialBar. Le regole qui assunte vanno confermate prima di applicarle al prodotto reale.

Leggere [la roadmap](15-Roadmap.md), congelare [il benchmark](14-Benchmark.md) e provare [lo schema dati](11-Dati.md). I comandi factory, i percorsi dei nuovi moduli e i contratti indicati sono proposte da implementare. La cartella include uno schema SQLite e una prova locale indipendente dal runtime.

## Mappa dei documenti

| Documento | Fase | Scopo |
|---|---|---|
| [Requisiti](01-Requisiti.md) | P02 | Analisi funzionale e versionamento dei requisiti |
| [Pianificazione](02-Pianificazione.md) | P03 | Backlog, dipendenze e scheduler |
| [Esecuzione](03-Esecuzione.md) | P04 | Esecuzione persistente e ripresa |
| [Costi](04-Costi.md) | P05 | Budget, prenotazioni e costo di consegna |
| [Qualita](05-Qualita.md) | P06 | QA indipendente e accettazione |
| [Memoria](06-Memoria.md) | P08 | Memoria di progetto e integrazione Teseo |
| [Componenti](07-Componenti.md) | P03 + P08 | Catalogo di componenti riutilizzabili |
| [Rilasci](08-Rilasci.md) | P07 | Build, staging e promozione in produzione |
| [Apprendimento](09-Apprendimento.md) | P12 | Apprendimento verificato e gestione delle regressioni |
| [Controllo](10-Controllo.md) | P11 | Centro di controllo multiprogetto |
| [Dati](11-Dati.md) | P01 | SQLite e contratti comuni |
| [Provider](12-Provider.md) | P10 | Adattatori Claude Code, Codex e Copilot CLI |
| [Manutenzione](13-Manutenzione.md) | P13 | Monitoraggio e manutenzione dopo il rilascio |
| [Benchmark](14-Benchmark.md) | P00 | Otto scenari di benchmark |
| [Roadmap](15-Roadmap.md) | P00–P13 | Ordine di sviluppo e criteri di uscita |

## Confine fra Core e Factory

Conservare il kit installabile attuale. Aggiungere un ramo esplicito factory al dispatcher caronte.cjs e delegare a factory/cli.cjs prima di inizializzare dipendenze opzionali. Separare i servizi di dominio dagli adattatori in factory/adapters. Caricare SQLite solo se richiesto. Evitare di spostare subito i file .claude esistenti. Il kit rimane il punto di applicazione delle regole di delega.

```mermaid
flowchart TD
 A["Richiesta"] --> B["Specifica approvata"]
 B --> C["Piano e budget"]
 C --> D["Supervisore persistente"]
 D --> E["Core e provider"]
 E --> F["QA indipendente"]
 F -->|Correzione| C
 F -->|Prove valide| G["Staging"]
 G --> H["Decisione di rilascio"]
 H --> I["Monitoraggio"]
 I -->|Incidente| C
 D <--> J["SQLite e artefatti"]
```

| Decisione | Responsabile | Evidenza |
|---|---|---|
| Regola di business e variazione di perimetro | Committente o referente | Specifica e decisione versionata |
| Proposta di lavoro | Analista e pianificatore | Grafo candidato |
| Partenza, budget, concorrenza | Supervisore host | Transazione, lock e riserva |
| Patch | Worker Core | Candidato congelato e test mirati |
| Accettazione | QA e host | Suite indipendente e matrice |
| Rilascio reale | Operatore autorizzato | Digest approvato e ricevuta deployment |

## Primo percorso completo

1. Acquisire brief-01 e approvare REQ-01 con AC-01. Definire PAY-01 e PAY-02 su una fixture con ordine O7. Congelare la suite fuori dall'ambiente di scrittura.
2. Creare T1 per analisi e T2 per modifica. Preparare uno snapshot per T1. Il suo handoff è un input immutabile di T2. Verificare i percorsi e scegliere il profilo tramite il Core.
3. Il supervisore riserva il budget di A2, acquisisce il worktree e avvia il fake. Simulare una caduta tra applicazione e conferma locale. Riconciliare senza applicare due volte.
4. Con il provider reale abilitato ripetere la prova su un progetto temporaneo. Conservare sia il candidato difettoso respinto sia build-7 corretta e trace-7. Un fallimento della suite indipendente riapre il lavoro.
5. Preparare release-7 su staging, provare il ritorno a release-6 e simulare un incidente. Confrontare costo e tempo con il Core da solo. Indicizzare in memoria solo fonti approvate.

## Integrazione con il codice esistente

Fonti lette su Caronte 2.4.0, revisione 1013d7736ae0f31e293cb0fa556ef3f814b8d33d. Prima dello sviluppo verificare eventuali differenze sul branch di lavoro.

- [package.json](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/package.json) — runtime e punto di ingresso.
- [caronte.cjs](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/caronte.cjs) — dispatcher esistente e isolamento opzionale.
- [CLAUDE.md](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/CLAUDE.md) — deleghe, verifiche e metodo ub-mode.
- [.claude/routing/ICM.md](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/.claude/routing/ICM.md) — manifest, dipendenze e input immutabili.
- [.claude/routing/CONSEGNA.md](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/.claude/routing/CONSEGNA.md) — baseline, piano, candidato e revisione.
- [TELEMETRY.md](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/TELEMETRY.md) — dati disponibili e limiti di attribuzione.
- [VERIFICA.md](https://github.com/manuel-albanesee/Caronte/blob/1013d7736ae0f31e293cb0fa556ef3f814b8d33d/VERIFICA.md) — limiti dei collaudi e delle ricevute.

### Collegamento operativo a ICM

Adattare i seguenti comandi esistenti a un manifest già validato. Il percorso qui indicato è dimostrativo. La verifica check esegue il comando dichiarato dal manifest. Consentire solo template controllati dall'host, senza accettare eseguibili derivati dal brief.

```sh
node .claude/routing/icm.cjs status .icm/salice/run.json
node .claude/routing/icm.cjs gate .icm/salice/run.json 02_fix
node .claude/routing/icm.cjs check .icm/salice/run.json 02_fix
```

Predisporre un adattatore che verifichi il formato di risposta della versione installata su fixture prima di automatizzarne la lettura. Eseguire gate prima della fase e check dopo aver prodotto gli output. Una ricevuta ICM non sostituisce la review della patch. La modalità isolata ha prerequisiti specifici, compresi file già presenti e puliti nel piano descritto dal protocollo. Se una creazione di file non è supportata, bloccare la modalità confinata o estenderla con test dedicati senza abbassare implicitamente le protezioni.

## Verifica del pacchetto

Lo schema dimostrativo e il relativo test si trovano in questa cartella. Le schede contengono esempi di payload indipendenti. Riferimenti come spec-1 e build-7 sono identificativi illustrativi. Le integrazioni esterne richiedono prove effettive prima dell'attivazione. Nessuna percentuale di risparmio o di autonomia viene presupposta.

## Guida al percorso integrato

Il primo pilota usa un playbook per bug, verifica la premessa in caso di due correzioni fallite e riproduce i rilievi sul candidato congelato. Aggiungere Arena solo dopo aver raccolto una baseline a candidato singolo.

**Collaudo PS-00** — Un caso semplice percorre una sola implementazione. Il report espone metodo selezionato e ragione.

Riferimenti pstack · [poteto-mode](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
