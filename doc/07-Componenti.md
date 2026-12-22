# 07 · Catalogo di componenti riutilizzabili

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P03 + P08 · Modulo proposto** `factory/registry/`

Rendere riutilizzabili moduli software verificati, con responsabilità e versioni esplicite. Iniziare con un componente fittizio di idempotenza degli ordini. FSR può suggerire candidati attraverso un indice dedicato. L'ammissione rimane un controllo deterministico della Factory.

## Contratto di integrazione

Il comando proposto `caronte factory registry --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "resolve",
  "capability": "order-idempotency",
  "runtime": "node22",
  "apiMajor": 1,
  "scope": "project",
  "target": "src/orders.js"
}
```

operation comprende propose, verify, publish, resolve, install e revoke. Un manifest completo aggiunge al record sotto inventario delle dipendenze, digest calcolato dall'host, fonte, proprietario, istruzioni di migrazione e test contrattuali. Il perimetro predefinito è privato al progetto.

**Esito nominale** — `component.resolved`. Restituire versione esatta, digest, motivazione, requisiti incompatibili e piano di modifica. Solo install autorizza l'avvio di una normale delega Core.

## Ordine di implementazione

### 07.1 · `manifest.cjs`

Versionare manifest e artefatto immutabili. Validare nome normalizzato, versione, runtime, dipendenze, permessi, configurazione, titolarità e licenza. Bloccare la condivisione di codice derivato da clienti finché diritti e assenza di dati specifici non sono documentati.

### 07.2 · `certify.cjs`

Costruire il pacchetto in ambiente pulito, verificare digest e inventario, controllare che le destinazioni restino nel progetto. Rifiutare percorsi assoluti, traversal e link esterni. Eseguire i test di contratto su una matrice di runtime supportati. Evitare script di installazione automatici non esaminati.

### 07.3 · `resolve.cjs`

Filtrare prima per perimetro, revoca, runtime, versione API e licenza ammessa. Poi ordinare per corrispondenza della capacità e versione stabile compatibile. Se non esistono candidati spiegare il motivo e pianificare sviluppo dedicato. Nessuna sostituzione silenziosa della major.

### 07.4 · `install.cjs`

Creare factory.lock.json con versione e hash esatti. Produrre in worktree isolato un diff di sorgenti, lockfile e configurazioni. Verificare conflitti e integrazione con la suite del consumatore. Per il modulo di esempio verificare stesso ordine e chiave, chiavi diverse e retry concorrenti.

### 07.5 · `revoke.cjs`

Indicizzare il legame progetto → versione → digest. Alla revoca bloccare nuove installazioni, elencare utilizzatori, aprire task di aggiornamento e verificare la versione corretta. Ripristinare codice e lockfile insieme se la nuova integrazione fallisce.

## Collaudo · `tests/factory/registry.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M07-01 | Versione 2 disponibile, richiesta major 1|Selezionata una 1.x idonea oppure nessun risultato |
| M07-02 | Pacchetto con digest diverso dal catalogo|Nessuna modifica applicata |
| M07-03 | Componente privato di altro cliente|Non compare neppure tra i suggerimenti |
| M07-04 | Revoca di una versione usata da due progetti|Due segnalazioni e nessuna nuova installazione |
| M07-05 | Installazione identica ripetuta|Diff vuoto e lockfile stabile |

## Esercizio e criterio di consegna

Rilevare riusi riusciti, tempo di integrazione e regressioni per versione. Confrontare con sviluppo dedicato di complessità simile includendo manutenzione. Criterio di consegna, due progetti dimostrativi installano lo stesso artefatto autorizzato senza dipendere da dati o configurazioni reciproche.

## Sottrazione prima del riuso

Prima di proporre un nuovo componente confrontare eliminazione di un duplicato, estensione di un componente certificato e sviluppo dedicato. Per sostituire una vecchia API inventariare i consumatori anche esterni, migrare i chiamanti e verificare la compatibilità prima della rimozione. Conservare il confronto nella decisione.

**Collaudo PS-07** — Un consumatore esterno non ancora migrato blocca la rimozione della vecchia API.

Riferimenti pstack · [principle-subtract-before-you-add](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-subtract-before-you-add/SKILL.md) · [principle-migrate-callers-then-delete-legacy-apis](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
