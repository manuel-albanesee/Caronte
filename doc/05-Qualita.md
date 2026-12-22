# 05 · QA indipendente e accettazione

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P06 · Modulo proposto** `factory/qa/`

Una ricevuta valida certifica l'esecuzione di un controllo sugli input dichiarati. Per dimostrare la copertura funzionale occorre associare i criteri alle osservazioni. Separare chi definisce l'oracolo, chi implementa e chi approva. Anche con lo stesso modello usare sessioni, permessi e materiali distinti.

## Contratto di integrazione

Il comando proposto `caronte factory qa --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "specRef": "spec-1",
  "candidateRef": "build-7",
  "suiteRef": "acceptance-1",
  "mapping": {
    "AC-01": [
      "PAY-01",
      "PAY-02"
    ]
  }
}
```

Il campo candidateRef punta a uno snapshot congelato. suiteRef identifica una suite indipendente con digest approvato. Le associazioni tra criterio e test devono coprire l'intero lotto approvato. L'esito è calcolato dall'host.

**Esito nominale** — `qa.accepted`. Restituire traceRef con specDigest, candidateDigest, suiteDigest, ambiente, prove per criterio e motivo dei blocchi. Un solo esito mancante impedisce la promozione del lotto.

## Ordine di implementazione

### 05.1 · `oracle.cjs`

Fornire al QA specifica, contratti pubblici e fixture, tenendo separata la patch. Congelare test e risultati attesi fuori dallo spazio scrivibile del worker. Per un bug eseguire sul commit precedente e documentare il fallimento atteso. Per una feature nuova usare stub o casi negativi controllati.

### 05.2 · `fixture.cjs`

Creare un ordine O7 in attesa con due sessioni cassiere. PAY-01 invia due comandi uguali in sequenza. PAY-02 sincronizza i client su una barriera e li libera insieme. Leggere stato persistito, storico e conteggio registrazioni tramite accesso di sola lettura. Verificare una sola transizione e un solo effetto. Ripetere la prova con database pulito.

### 05.3 · `evidence.cjs`

Acquisire diff reale, esito test mirati, revisione, suite completa, controlli ub-mode applicabili e prove di accettazione. Separare skipped, failed, stale, infra_error e passed. Un mutante sopravvissuto richiede test o motivazione verificata di equivalenza secondo il protocollo Core. Rifiutare suite alterate dal candidato.

### 05.4 · `decide.cjs`

Per ogni criterio richiedere mapping non vuoto e tutti i risultati freschi e positivi. Calcolare copertura come criteri provati diviso criteri approvati. Se il denominatore è zero, bloccare. Un retry positivo dopo un esito intermittente richiede analisi della causa. L'eventuale riduzione del lotto avviene solo attraverso una nuova specifica.

### 05.5 · `handoff.cjs`

Generare matrice per requisito, commit, test, ambiente, evidenza e risultato. Se fallisce aprire un task di correzione con riproduzione minima, esito atteso e osservato. Ricalcolare le prove dopo ogni modifica. Per modifiche UI aggiungere test tastiera, focus e verifica manuale dei criteri non automatizzabili.

## Collaudo · `tests/factory/qa.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M05-01 | Candidato salva due pagamenti ma restituisce una sola risposta|PAY-02 fallisce sulla persistenza |
| M05-02 | Suite verde con criterio senza test|Blocco MISSING_COVERAGE |
| M05-03 | Alterare configurazione dopo il test|Evidenza stale |
| M05-04 | Worker modifica l'oracolo per far passare il test|Digest non valido e candidato respinto |
| M05-05 | Rimuovere il controllo di idempotenza in una copia|La suite segnala la regressione |

## Esercizio e criterio di consegna

Riportare copertura per criticità, test intermittenti e difetti sfuggiti in produzione. Per ritirare un'accettazione emettere qa.revoked e annullare promozioni pendenti. Consegnare una matrice completamente ricostruibile e almeno un candidato deliberatamente difettoso respinto per ogni regola critica.

## Interrogate e Blast Radius

Separare la ricerca dei guasti dalla correzione. Il reviewer produce un test o una riproduzione confinata, l'host la esegue nuovamente su identico candidato. Collegare ogni rilievo a un criterio. Per il pagamento confrontare storico persistito e risposta HTTP. Un esito verde della sola API non basta. Mantenere anche rischi aperti non riproducibili con gravità e responsabile.

**Collaudo PS-05** — Una segnalazione sul candidato A riprodotta solo su B non diventa prova contro A.

Riferimenti pstack · [interrogate](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/interrogate/SKILL.md) · [blast-radius](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/blast-radius/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
