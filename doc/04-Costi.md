# 04 · Budget, prenotazioni e costo di consegna

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P05 · Modulo proposto** `factory/budget/`

Separare limite autorizzato, impegni ancora aperti, costo effettivo e stima. La telemetria di Caronte può essere disattivata e non attribuisce con certezza ogni token al singolo tool. Usare le ricevute di consumo del provider dove disponibili. Il ledger deve funzionare anche con telemetria facoltativa spenta.

## Contratto di integrazione

Il comando proposto `caronte factory budget --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "reserve",
  "attemptId": "A2",
  "limitMicro": 3000000,
  "currency": "EUR",
  "pricingVersion": "demo-1"
}
```

Importi interi in milionesimi di euro. operation accetta reserve, settle, release e reconcile. reserve richiede il massimo addebitabile verificabile, settle una fonte e una chiave esterna univoca. Una versione del tariffario vale per l'intero tentativo.

**Esito nominale** — `budget.reserved`. Restituire reservationId, capMicro, availableMicro e pricingVersion. Ogni regolazione produce una riga di movimento e un evento distinto.

## Ordine di implementazione

### 04.1 · `pricing.cjs`

Conservare tariffe per modello e unità, distinguendo input, output, letture e scritture cache. Usare aritmetica intera e arrotondare per eccesso la riserva. Includere il massimo numero di chiamate, contesto e output. Per abbonamenti riportare a parte costo imputato e consumo di quota. In mancanza di un limite garantito, negare la modalità a tetto rigido.

### 04.2 · `reserve.cjs`

In BEGIN IMMEDIATE calcolare disponibile = tetto − consuntivi netti − riserve aperte. Se inferiore al massimo richiesto restituire BUDGET_BLOCKED e nessuna partenza. Prenotare e associare al tentativo nella stessa transazione del claim. Ripetere la verifica per escalation di modello e retry.

### 04.3 · `settle.cjs`

Una ricevuta da 2,10 € chiude una riserva da 3 € e libera 0,90 €. Con tetto 50 €, consuntivo iniziale 18,42 € e nessun altro impegno, la disponibilità passa da 31,58 a 28,58 e infine a 29,48 €. Se il dato manca mantenere il vincolo, segnalare pending e riconciliare col provider.

### 04.4 · `reconcile.cjs`

Registrare rettifiche compensative con motivo e riferimento al movimento originale. Un costo eccedente va contabilizzato integralmente, con blocco delle partenze e segnalazione dello scostamento. Nessun azzeramento a fine sessione. Proibire somme tra valute senza conversione tracciata.

### 04.5 · `report.cjs`

Separare sviluppo, review, retry, infrastruttura e lavoro umano. Dividere per requisiti distinti accettati nel lotto, indicando n.d. se zero. Stimare il residuo per classe usando la mediana dei lavori comparabili e indicare dimensione campione. Una previsione non concede fondi.

## Collaudo · `tests/factory/budget.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M04-01 | Due riserve da 3 € con 5 € residui|Solo una ammessa anche con due connessioni |
| M04-02 | Reinviare ricevuta identica|Un solo addebito |
| M04-03 | Ricevuta assente dopo crash|Importo ancora impegnato |
| M04-04 | Costo maggiore della riserva|Importo vero registrato, progetto sospeso |
| M04-05 | Tariffa mancante e tetto rigido|Nessuna chiamata a pagamento |

## Esercizio e criterio di consegna

Misurare differenza fra stimato e reale, riserve vecchie, costo delle rilavorazioni e percentuale di movimenti riconciliati. Per correggere una tariffa versionarla e ricalcolare le stime future. Consegnare un estratto che ricostruisca il saldo per tentativo al singolo microeuro.

## Costo delle alternative

Per Arena riservare in anticipo il massimo complessivo di candidati, revisioni, integrazione e prova finale. Esempio con tre candidati da 2 €, revisione da 1 € e integrazione da 2 €, occorrono 9 €. Con 8 € ridurre il numero prima del lancio, se la policy lo consente. Con un solo candidato registrare modalità ordinaria.

**Collaudo PS-04** — Due prenotazioni simultanee non usano due volte il margine per la verifica finale.

Riferimenti pstack · [arena](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/arena/SKILL.md) · [benchmark-checklist](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/benchmark-checklist/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
