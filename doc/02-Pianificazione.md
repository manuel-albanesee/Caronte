# 02 · Backlog, dipendenze e scheduler

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P03 · Modulo proposto** `factory/planner/`

Scomporre una specifica approvata in epic, funzionalità, storie e task. Solo le foglie sono eseguibili. Il piano descrive il lavoro futuro, ICM conserva le prove delle singole fasi. Il primo scheduler opera su un solo progetto.

## Contratto di integrazione

Il comando proposto `caronte factory planner --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "specRef": "spec-1",
  "nodes": [
    {
      "id": "T1",
      "ac": [
        "AC-01"
      ],
      "after": [],
      "mode": "read",
      "paths": [
        "src/orders.js"
      ],
      "priority": 5
    },
    {
      "id": "T2",
      "ac": [
        "AC-01"
      ],
      "after": [
        "T1"
      ],
      "mode": "write",
      "paths": [
        "src/orders.js",
        "tests/orders.test.js"
      ],
      "priority": 7
    }
  ]
}
```

specRef deve risolversi alla revisione approvata. Ogni nodo ha ID, riferimenti ai criteri, elenco di predecessori, mode read o write, percorsi relativi e priorità intera 0–9. I task tecnici senza criterio richiedono un genitore tracciabile e una motivazione.

**Esito nominale** — `plan.committed`. Persistono grafo, ordine riproducibile, file autorizzati e hash della specifica. Restituire planRef, ready e blocked con motivo.

## Ordine di implementazione

### 02.1 · `decompose.cjs`

Produrre una proposta JSON con specialisti candidati da FSR. Separare analisi, sviluppo e verifica. Applicare i limiti di routing del Core a ogni profilo. Tenere il piano dell'agente in bozza fino a validazione completa.

### 02.2 · `graph.cjs`

Indicizzare nodi per ID e archi predecessore → successore. Rifiutare autoarchi, riferimenti mancanti e duplicati. Applicare Kahn con coda ordinata. Se restano nodi, usare DFS sui residui per mostrare un ciclo concreto. Salvare tutto in una transazione solo dopo esito positivo.

### 02.3 · `schedule.cjs`

Un nodo è pronto se tutti i prerequisiti sono succeeded con prove valide e il progetto è attivo. Ordinare per priorità decrescente, poi per data di creazione e ID. Dopo ogni attesa di 30 minuti aumentare di uno la priorità effettiva sino a 9. Verificare anche la disponibilità di budget, capacità e lock prima del claim.

### 02.4 · `icm-plan.cjs`

Dare a ogni tentativo un runId univoco. Materializzare CONTEXT.md e run.json usando template fidati. Fare leggere a T1 uno snapshot immutabile di src/orders.js, poi passare il suo handoff a T2. Dichiarare tutti i file scrivibili tra gli outputs. Collegare ICM_RUN e ICM_STAGE. Un solo writer per worktree, lettori paralleli su snapshot separati.

### 02.5 · `replan.cjs`

Se cambia un input, percorrere in ampiezza i discendenti. Fermare nuove partenze, invalidare prove dipendenti e produrre nuova revisione del piano. Conservare ID logici tra revisioni e assegnare nuovi ID fisici ai task ricreati. Non scavalcare un predecessore fallito.

## Collaudo · `tests/factory/planner.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M02-01 | A → B → A|PLAN_CYCLE con percorso, zero scritture parziali |
| M02-02 | T2 dipende da T9 inesistente|UNKNOWN_DEP prima della creazione dei run |
| M02-03 | Due writer pronti sullo stesso worktree con file diversi|Un solo claim concesso |
| M02-04 | Invertire ordine dei nodi nel JSON mantenendo le date|Stesso ordine di selezione |
| M02-05 | Cambiare input di T1 con T2 concluso|T2 perde validità, ramo indipendente invariato |

## Esercizio e criterio di consegna

Rilevare età della coda, cause di blocco e attesa per lock. Esportare un comando di spiegazione per task che elenchi esattamente i predecessori mancanti. Per ripristinare il piano precedente rigenerarlo contro la specifica attiva e ricontrollare le prove. La consegna richiede esecuzione deterministica con orologio simulato e nessuna doppia scrittura.

## Architect e scelta del metodo

Prima di dividere il lavoro scrivere il chiamante minimo, il risultato normale, gli errori e il proprietario dello stato. Il contratto reserve → settle deve chiarire chi libera una riserva in caso di timeout. FSR suggerisce un playbook versionato con input, passi, output e verifiche. Tradurre ogni passo in una fase ICM verificabile e congelare il piano prima della delega.

**Collaudo PS-02** — Rimuovere il contratto di uscita di un passo impedisce di rendere eseguibile il piano.

Riferimenti pstack · [architect](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/architect/SKILL.md) · [poteto-mode](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/SKILL.md) · [figure-it-out](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/figure-it-out/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
