# 10 · Centro di controllo multiprogetto

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P11 · Modulo proposto** `factory/control/`

Consentire a un operatore di vedere quale progetto è fermo, perché e quale decisione serve. La prima versione è una CLI locale. La dashboard web legge la stessa proiezione e invia comandi al supervisore. Un database distinto per progetto limita le contaminazioni accidentali.

## Contratto di integrazione

Il comando proposto `caronte factory control --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "operation": "inspect",
  "include": [
    "progress",
    "cost",
    "blocks",
    "workers"
  ],
  "maxAgeSeconds": 30
}
```

operation ammette list, inspect, pause, resume, approve e deny. Il server ricava gli ambiti dall'identità verificata. Le mutazioni richiedono expectedVersion e motivazione. Per approvazioni includere l'ID della richiesta e il digest mostrato all'operatore.

**Esito nominale** — `control.snapshot`. Per inspect restituire asOf, revisione, avanzamento verificato, riserve, stato, blocchi e prossima operazione consentita. Le letture non mutano lo storico di dominio.

## Ordine di implementazione

### 10.1 · `projection.cjs`

Registrare localmente solo progetto, percorso autorizzato e alias. Consumare eventi ordinati per sequenza, conservare cursore per progetto e ricostruire da snapshot se esiste un salto. Escludere prompt e percorsi privati dal riepilogo. Nessuna somma fra valute o costi non confrontabili.

### 10.2 · `portfolio.cjs`

Assegnare capacità globale con rotazione tra progetti e limite per progetto. Iniziare con due slot simulati e un writer per worktree. Un lock mancante nel registro centrale dopo crash richiede confronto coi supervisori locali. Un progetto sospeso mantiene i propri impegni senza nuove partenze.

### 10.3 · `api.cjs`

Proporre GET /v1/projects, GET /v1/projects/{id} e POST /v1/projects/{id}/commands. Filtrare prima della ricerca. Ruoli viewer per lettura, operator per pausa e ripresa, approver per decisioni specifiche. Rifiutare identità o ambito non verificabili. Iniziare su loopback autenticato, con protezione delle richieste di modifica e senza accesso diretto del browser ai DB.

### 10.4 · `ui.cjs`

Mostrare in ordine blocchi urgenti, lavoro attivo e storico. Avanzamento = requisiti accettati sulla revisione corrente diviso requisiti del lotto. Mostrare n.d. se vuoto. Una scheda di decisione contiene rischio, diff, costo massimo, scadenza e annullamento possibile. Navigazione da tastiera, focus recuperato dopo dialogo e stato espresso anche in testo.

### 10.5 · `actions.cjs`

Se il dato è più vecchio di maxAgeSeconds, richiedere aggiornamento prima di agire. Inviare chiave di idempotenza e versione visualizzata. Con conflitto ricaricare il confronto e attendere nuova scelta. Hermes, se introdotto, invoca la medesima API con identità mappata e permessi minimi.

## Collaudo · `tests/factory/control.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M10-01 | Due finestre approvano la stessa operazione|Una sola transizione |
| M10-02 | Viewer tenta resume|Diniego senza modifica |
| M10-03 | Tre progetti pronti e due slot|Tutti avanzano nella rotazione senza superare due slot |
| M10-04 | Perdita di un evento intermedio|Proiezione ricostruita prima di nuove decisioni |
| M10-05 | Disconnettere un progetto|Stato obsoleto visibile e altri progetti operativi |

## Esercizio e criterio di consegna

Monitorare ritardo proiezioni, età delle decisioni e tempo di attesa per progetto. Se la UI fallisce tornare alla CLI e ricostruire le viste senza rigiocare i comandi. Collaudo finale con tre progetti, un blocco di budget, un guasto provider e un progetto sano che continua.

## Riepilogo decisionale

Un riepilogo breve dal cursore dell'operatore mostra cambiamenti verificati, costi, ipotesi smentite, rischi aperti e decisioni in attesa. Ogni azione mostra scadenza, impatto e prova. I dettagli restano consultabili a richiesta. Una ripresa ricostruisce lo stato dai dati persistiti.

**Collaudo PS-10** — Dopo disconnessione il riepilogo include una sola volta gli eventi mancanti e segnala i dati obsoleti.

Riferimenti pstack · [ketchup](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/ketchup/SKILL.md) · [show-me-your-work](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/show-me-your-work/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
