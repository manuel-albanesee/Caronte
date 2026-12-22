# 09 · Apprendimento verificato e gestione delle regressioni

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P12 · Modulo proposto** `factory/learning/`

Generare proposte di miglioramento da dati verificati. FSR può produrre candidati di retrieval, il Core conserva il controllo sulle policy. Tenere separati i dati usati per suggerire una modifica e i casi riservati alla valutazione.

## Contratto di integrazione

Il comando proposto `caronte factory learning --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "baseline": "index-1",
  "candidate": "index-2",
  "dataset": "retrieval-holdout-1",
  "metric": "recall@5",
  "segments": [
    "hibernate",
    "laravel"
  ],
  "maxCriticalLoss": 0
}
```

La proposta modifica una sola variabile e dichiara baseline, candidato, dataset congelato, obiettivo primario e vincoli. Gli esempi Hibernate e Laravel sono segmenti suggeriti per riprodurre le regressioni osservate in passato.

**Esito nominale** — `experiment.evaluated`. Restituire reportRef, delta per segmento, campioni, costi, errori, esito e motivazione. Una valutazione positiva genera una proposta da approvare.

## Ordine di implementazione

### 09.1 · `collect.cjs`

Associare alle deleghe skill suggerite e caricate, esito QA, retry e consumo disponibile. Escludere prompt, segreti e contenuti di clienti senza autorizzazione. Con telemetria spenta lavorare solo su fixture esplicite. Distinguere mancato recupero, scelta errata e implementazione errata.

### 09.2 · `dataset.cjs`

Etichettare per ciascuna query l'insieme dei risultati pertinenti. Raggruppare duplicati e varianti dello stesso problema prima di dividere train, validazione e test. Versionare dataset, giudizi e configurazione. Il test finale rimane invisibile al generatore di proposte.

### 09.3 · `compare.cjs`

Sulle stesse query calcolare recall@5 come pertinenti nei primi cinque diviso pertinenti attesi. Calcolare precision@5 dividendo per cinque. Per query senza risposta usare tasso di astensione. Confrontare differenze appaiate e riportare numerosità e intervalli bootstrap per famiglia. Registrare indice, versione modello e stato cache.

### 09.4 · `decide.cjs`

Esempio controllato, Hibernate scende da 10/10 a 8/10 e Laravel sale da 5/10 a 9/10. Con Hibernate protetto il miglioramento aggregato viene respinto. Definire prima della prova tolleranze di qualità e costo. Campioni insufficienti restano inconcludenti. Nessuna modifica automatica ai vincoli di sicurezza.

### 09.5 · `promote.cjs`

Pubblicare il candidato in modalità ombra. Dopo approvazione attivare su un solo progetto di prova, con indice precedente disponibile. Al primo errore critico ripristinare il puntatore, verificare digest e rieseguire i casi falliti. Conservare la proposta respinta per evitare cicli.

## Collaudo · `tests/factory/learning.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M09-01 | Regressione Hibernate con media aggregata migliore|Candidato respinto |
| M09-02 | Stessa domanda presente in train e test|Dataset respinto |
| M09-03 | Evento duplicato|Una sola osservazione |
| M09-04 | Set senza esempi pertinenti|Astensione calcolata senza divisione per zero |
| M09-05 | Ripristino indice precedente|Ranking iniziale riprodotto sulle fixture |

## Esercizio e criterio di consegna

Misurare miglioramenti confermati in produzione, regressioni per famiglia e costo per requisito accettato. Consegnare una coppia di esperimenti riproducibili, uno ammesso e uno respinto, con motivi consultabili. Disattivare il raccoglitore senza interrompere lo scheduler.

## Correct, Reflect e Automate Me

Separare errori ricorrenti da preferenze personali. Dopo due episodi distinti della stessa classe proporre una prevenzione strutturale. Reflect registra una tecnica riuscita con prova e limiti. Automate Me trasforma una sequenza ripetuta in un playbook privato proposto. Escludere cronologie non autorizzate. Validare su casi riservati prima di promuovere o condividere.

**Collaudo PS-09** — Lo stesso errore riportato da tre reviewer conta una sola volta. Un errore indipendente successivo abilita la proposta.

Riferimenti pstack · [correct](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/correct/SKILL.md) · [reflect](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/reflect/SKILL.md) · [automate-me](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/automate-me/SKILL.md) · [no-prose](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/no-prose/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
