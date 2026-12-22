# 06 · Memoria di progetto e integrazione Teseo

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P08 · Modulo proposto** `factory/memory/`

Introdurre una porta di lettura e pubblicazione verso Teseo, cominciando con un archivio locale di documenti JSON. Le operazioni qui definite sono contratti da implementare. L'esistenza di endpoint remoti compatibili va verificata nel progetto Teseo. ICM resta autorevole sulle prove, FSR sulla selezione di competenze.

## Contratto di integrazione

Il comando proposto `caronte factory memory --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "upsert",
  "subject": "REQ-01",
  "relation": "verified_by",
  "object": "PAY-02",
  "sourceRef": "trace-7",
  "revision": 1
}
```

operation ammette upsert, impact, retract e rebuild. Il perimetro cliente e progetto deriva dalla sessione autorizzata. Ogni relazione contiene fonte, revisione e intervallo di validità. Vietare relazioni prive di riferimenti verificabili nel contesto operativo.

**Esito nominale** — `memory.indexed`. Per upsert restituire factId e sourceDigest. impact restituisce percorsi con fonti, elementi esclusi per obsolescenza e un indicatore di incompletezza.

## Ordine di implementazione

### 06.1 · `ontology.cjs`

Definire nodi Requirement, Decision, Component, Test, Release e Incident. Consentire solo archi tipizzati come Requirement → verified_by → Test e Component → implements → Requirement. Distinguere provenienza documentata e relazione suggerita da NER. Solo la prima entra nei vincoli operativi.

### 06.2 · `publish.cjs`

Consumare eventi approvati dalla outbox con chiave univoca evento più versione dello schema. Esportare estratti minimi senza segreti o dati di clienti. Scrivere prima nella proiezione locale. L'adattatore Teseo conferma il cursore solo dopo ricevuta. I duplicati producono lo stesso factId.

### 06.3 · `impact.cjs`

Per una modifica a OrderService seguire gli archi anche in senso inverso per trovare requisiti e test. Limitare la ricerca iniziale a due salti e 20 risultati, con insieme dei visitati. Ordinare per validità della fonte, distanza e data. Mostrare il percorso e segnalare il taglio. Nessun attraversamento tra clienti.

### 06.4 · `context.cjs`

Passare al coordinatore solo estratti attribuiti entro un budget di contesto. Un documento indicizzato può contenere istruzioni ostili e va trattato come dato. Se due decisioni valide confliggono, aprire richiesta di arbitraggio. Con Teseo offline usare fonti locali verificate e indicare copertura ridotta.

### 06.5 · `rebuild.cjs`

A una revoca chiudere la validità della relazione e rimuoverla da cache e risultati attivi. Ricostruire un indice ombra dalle fonti valide, confrontare conteggi e query campione e commutare atomicamente. Conservare traccia minima della revoca secondo le regole del cliente.

## Collaudo · `tests/factory/memory.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M06-01 | Due clienti con identico ID requisito|Zero risultati oltre il perimetro autorizzato |
| M06-02 | Consegnare due volte lo stesso evento|Un solo fatto attivo |
| M06-03 | Fonte revocata con cache popolata|Assente anche nelle risposte da cache |
| M06-04 | Grafo ciclico e query limitata|Terminazione e percorso senza ripetizioni |
| M06-05 | Teseo indisponibile|Lavoro locale continua, sincronizzazione pendente visibile |

## Esercizio e criterio di consegna

Misurare risultati con fonte valida, ritardo del cursore e precisione su query annotate. In caso di errore disabilitare il connettore, mantenere la coda e ricostruire il solo indice interessato. Prima di attivare il remoto verificare API, autorizzazioni e regole di esportazione del cliente.

## Why, Recall e analisi di impatto

Aggiungere Assumption, Invariant, Risk, Evidence, FailureMode e DependencyContract. Consentire Decision → assumes → Assumption, Evidence → supports → Invariant, FailureMode → threatens → Invariant, Risk → concerns → DependencyContract. How descrive il presente, Why cerca commit, PR e decisioni, Recall recupera fonti autorizzate. Etichettare ogni motivazione documented, inferred o unknown. Per ogni rischio registrare la prova più forte disponibile e la revisione osservata.

**Collaudo PS-06** — Un commit che mostra solo una modifica non dimostra l'intento dell'autore. Revocare la fonte rimuove anche la motivazione dalle proiezioni attive.

Riferimenti pstack · [how](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/how/SKILL.md) · [why](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/why/SKILL.md) · [recall](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/recall/SKILL.md) · [blast-radius](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/blast-radius/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
