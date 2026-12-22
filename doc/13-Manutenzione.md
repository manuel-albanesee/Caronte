# 13 · Monitoraggio e manutenzione dopo il rilascio

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P13 · Modulo proposto** `factory/incident/`

Collegare un'anomalia al rilascio e alla regola di business interessata. Il primo segnale del pilota è una seconda registrazione di pagamento per la stessa operazione. Il monitor osserva dati minimizzati e non modifica ordini reali.

## Contratto di integrazione

Il comando proposto `caronte factory incident --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "ingest",
  "signal": "duplicate-payment",
  "releaseRef": "release-7",
  "environment": "production",
  "sourceEvent": "evt-99",
  "count": 1,
  "observedAt": "2026-12-22T09:00:00Z"
}
```

operation ammette ingest, acknowledge, contain, resolve e reopen. L'origine deve appartenere a un ambiente registrato. Il segnale include release, finestra temporale UTC e identificativo opaco dell'evento. Nessun dato di carta o nominativo.

**Esito nominale** — `incident.opened`. Restituire incidentId, gravità, releaseRef, responsabile, runbook e prossima verifica. Gli aggiornamenti aggiungono evidenze allo stesso incidente.

## Ordine di implementazione

### 13.1 · `detect.cjs`

Definire segnali sintetici e contatori applicativi. Per il pilota un doppio pagamento confermato è critico. Per errori generici usare ad esempio oltre 2% su almeno 100 richieste in due finestre consecutive di cinque minuti. Per volumi inferiori usare sonde sintetiche separate. Calibrare tali valori prima del rilascio.

### 13.2 · `triage.cjs`

Deduplicare per origine ed evento, raggruppare per progetto, ambiente, release e sintomo. Stati open → acknowledged → contained → monitoring → resolved. Conservare primo e ultimo evento, impatto e referente. Distinguere doppia notifica da doppio movimento persistito tramite verifica autorizzata in lettura.

### 13.3 · `contain.cjs`

Per impatto critico sospendere le promozioni e informare l'operatore tramite canali abilitati. Proporre la disattivazione della sola funzione interessata o rollback compatibile. Applicare interventi solo entro autorizzazioni esplicite o runbook preapprovati. Nessun rimborso automatico, modifica diretta dei dati o cancellazione di prove.

### 13.4 · `repair.cjs`

Riprodurre con fixture depurata e versione esatta. Collegare un bug a REQ-01 e introdurre prima il test fallente. Passare attraverso planner, budget, QA e staging. Evitare che la procedura di emergenza scavalchi le verifiche di integrità.

### 13.5 · `close.cjs`

Dopo la correzione controllare due finestre sane e una prova sintetica riuscita. Se manca traffico sufficiente mantenere monitoring. Richiedere conferma del responsabile per impatti economici. Redigere cronologia, causa, azioni preventive e proprietari. Riattivare il caso se il segnale ricompare.

## Collaudo · `tests/factory/incident.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M13-01 | Ricevere due copie dello stesso evento|Un solo incidente e conteggio invariato |
| M13-02 | Due notifiche per un unico movimento|Nessuna correzione finanziaria |
| M13-03 | Perdita della sorgente di metriche|Stato sconosciuto e chiusura impedita |
| M13-04 | Regressione durante monitoring|Riapertura con storia preservata |
| M13-05 | Schema incompatibile con la release precedente|Ripristino automatico impedito |

## Esercizio e criterio di consegna

Registrare tempo di rilevazione, presa in carico e ripristino, recidive e falsi allarmi. In caso di malfunzionamento del monitor mantenere aperti gli incidenti e passare a controllo manuale. Consegnare una simulazione completa di incidente collegata al bug, alla prova di regressione e al rilascio correttivo.

## Indagine su runtime e tracce

All'incidente congelare versione, timestamp, configurazione depurata e finestra del segnale. Ricostruire gli eventi per correlazione, individuare il primo scostamento e riprodurre la sequenza su fixture. Separare causa accertata, ipotesi e lacune. Trasferire il caso confermato alla suite di regressione e a Correct.

**Collaudo PS-13** — Due notifiche con ordine temporale invertito non vengono attribuite automaticamente a due addebiti.

Riferimenti pstack · [why](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/why/SKILL.md) · [principle-fix-root-causes](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-fix-root-causes/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
