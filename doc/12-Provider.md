# 12 · Adattatori Claude Code, Codex e Copilot CLI

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P10 · Modulo proposto** `factory/provider/`

Estrarre la dipendenza dal provider dietro un contratto interno. La prima implementazione reale usa Claude Code conservando le regole del kit. Codex e Copilot sono obiettivi successivi. La compatibilità di ogni versione installata deve essere provata localmente.

## Contratto di integrazione

Il comando proposto `caronte factory provider --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "probe",
  "provider": "fake",
  "required": [
    "structured_result",
    "cancel",
    "isolated_write"
  ]
}
```

probe rileva capacità, run consuma un brief con profilo e perimetro, inspect e cancel richiedono un handle opaco. Il chiamante seleziona un ID da catalogo locale. Le opzioni sono validate dall'adattatore.

**Esito nominale** — `provider.probed`. Restituire versione, disponibilità e capacità verificate con data della prova. Per run normalizzare handle, esito, usageSource, artifacts e cause di errore.

## Ordine di implementazione

### 12.1 · `port.cjs`

Definire probe(), start(brief,policy), inspect(handle), cancel(handle) e usage(handle). Il provider non assegna succeeded. Normalizzare esiti completed, transient, denied, cancelled e unknown. Trattare output testuale e report del modello come proposte da verificare.

### 12.2 · `fake.cjs`

Simulare sequenze predeterminate, ritardi, risposte duplicate, errore dopo effetto e costo assente. Congelare orologio e ID nei test. Far usare al fake gli stessi percorsi di validazione del provider reale.

### 12.3 · `claude.cjs`

Tracciare l'avvio corrente dal dispatcher caronte.cjs. Separare bootstrap interattivo e worker batch. Verificare installazione, routing, ICM, hook e isolamento sul progetto temporaneo. Evitare aggiornamenti automatici nel mezzo di un run. Se la versione non supporta avvio controllato, lasciare il profilo solo interattivo.

### 12.4 · `other.cjs`

Implementare un adattatore alla volta. Per Codex e Copilot ricostruire i controlli mancanti sul lato host e verificarli su fixture. Iniziare in sola lettura. Abilitare scrittura solo dopo prova di confinamento, revisione, verifica, stop e limiti di costo. Nessuna equivalenza implicita fra nomi di modelli.

### 12.5 · `select.cjs`

Filtrare per autorizzazione cliente, capacità dimostrate, tetto di modello e budget. Ordinare i candidati idonei per esiti storici comparabili e costo atteso. In caso di fallback confermare prima cessazione ed effetti del tentativo precedente. Trasferire solo brief e riferimenti consentiti.

## Collaudo · `tests/factory/provider.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M12-01 | Versione binario diversa da quella certificata|Nuova probe richiesta |
| M12-02 | Manca isolated_write per un lavoro confinato|Nessun fallback meno restrittivo |
| M12-03 | Output troncato con exit code 0|Esito unknown e nessuna accettazione |
| M12-04 | Provider non espone costi|Valore sconosciuto, mai zero implicito |
| M12-05 | Cambio provider durante un effetto incerto|Nuovo avvio bloccato |

## Esercizio e criterio di consegna

Salvare una matrice per sistema operativo, versione, modalità e prova. Un adattatore si disattiva per configurazione senza modificare gli altri. Consegnare suite di conformità condivisa e risultati separati tra simulazioni e sessioni autenticate.

## Revisione tra modelli

Associare ruoli ai provider certificati anziché fissare nomi di modelli nei playbook. Separare le sessioni dei concorrenti e nasconderne l'identità ai giudici. Se il secondo provider è vietato dal cliente, usare sessioni separate dello stesso modello quando ammesso, dichiarando la minore diversità.

**Collaudo PS-12** — Il provider non autorizzato non riceve neppure un estratto del diff.

Riferimenti pstack · [setup-pstack](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/setup-pstack/SKILL.md) · [arena](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/arena/SKILL.md) · [interrogate](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/interrogate/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
