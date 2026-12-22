# 03 · Esecuzione persistente e ripresa

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P04 · Modulo proposto** `factory/runner/`

Il supervisore locale governa le sessioni senza dipendere dalla loro cronologia. Iniziare con un processo in primo piano e un provider simulato. Il servizio di sistema è facoltativo dopo i test di recupero. Le operazioni a pagamento dipendono da P05.

## Contratto di integrazione

Il comando proposto `caronte factory runner --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "action": "start",
  "taskId": "T2",
  "timeoutMs": 120000,
  "provider": "fake"
}
```

action ammette start, pause, resume, drain, cancel e status. Per operazioni su un task indicare taskId. timeoutMs è un intero positivo entro il limite della policy. Il chiamante non può scegliere eseguibili o parametri shell.

**Esito nominale** — `attempt.started`. Per start riportare attemptId, fence e deadline. Il completamento passa per verifying e produce attempt.finished con receiptRef. Gli altri comandi restituiscono lo stato effettivo.

## Ordine di implementazione

### 03.1 · `claim.cjs`

In transazione verificare stato ready, versione, lock e riserva. Incrementare fence, creare attempt con scadenza, segnare running e registrare intento di avvio. Chiudere la transazione prima dello spawn. All'avvio rileggere il fence. Il supervisore è il solo autore degli effetti nel repository reale.

### 03.2 · `spawn.cjs`

Preparare directory isolata per tentativo, ambiente minimo, argv separati e limiti di tempo e output. Conservare identificativo processo e istante di creazione per evitare riutilizzo del PID. Prevedere gestione dell'albero con Job Object su Windows o gruppo di processi su Linux tramite adattatore collaudato. Se il contenimento richiesto manca, bloccare.

### 03.3 · `watch.cjs`

Valori iniziali configurabili, heartbeat ogni 10 s e lease 45 s. Rinnovare solo con token corrente. Dopo timeout chiedere stop, attendere 5 s e terminare il gruppo posseduto. pause ferma nuovi claim, drain attende quelli attivi, cancel invalida il fence e attende la conferma di arresto. Nessun rilascio del lock prima della riconciliazione.

### 03.4 · `recover.cjs`

A ogni riavvio controllare tentativi scaduti e intenti incompleti. Consultare stato provider, journal delivery e ICM status. Se completato verificare digest e ricevute. Se sicuramente mai eseguito riprogrammare. In caso ambiguo registrare blocked con causa uncertain_effect. La sola scadenza del lease non autorizza un secondo effetto.

### 03.5 · `retry.cjs`

Per indisponibilità temporanea certa consentire due retry oltre al primo tentativo. Attesa minima 5 e 10 secondi più jitter, rispettando indicazioni di attesa più lunghe del provider. Errori di permesso, di piano o di qualità richiedono correzione. Prima di ogni nuovo tentativo riservare di nuovo il costo.

### 03.6 · `finish.cjs`

Validare fence, diff e piano. Verificare le prove ICM correnti e il rapporto indipendente prima di applicare. Rileggere HEAD e snapshot subito prima dell'applicazione. Persistenza di esito, evento e consuntivo in un unico commit locale. Un task riuscito non equivale a un requisito accettato.

## Collaudo · `tests/factory/runner.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M03-01 | Arresto dopo il claim prima dello spawn|Un solo tentativo recuperabile se assenza di effetto dimostrata |
| M03-02 | Arresto dopo apply prima del commit locale|Riconciliazione dal journal, nessuna seconda applicazione |
| M03-03 | Risposta tardiva con fence precedente|STALE_ATTEMPT senza modifica del repository |
| M03-04 | Tre timeout confermati senza effetti|Task bloccato dopo tre tentativi totali |
| M03-05 | Simulare processo figlio su entrambi i sistemi operativi|Nessun orfano e nessun processo estraneo terminato |
| M03-06 | Pause e successivo riavvio|Progetto ancora in pausa, nessun nuovo claim |

## Esercizio e criterio di consegna

Registrare tempo di recupero, tentativi scaduti, orfani ed effetti incerti. Per disattivare il servizio usare drain, verificare zero processi posseduti, conservare DB e snapshot. Criterio di uscita, ogni punto di interruzione produce un solo risultato valido oppure un blocco spiegato. Provare anche un riavvio reale su Windows e Linux.

## Riesame delle premesse e parallelismo

Registrare hypothesisId, gateId e digest dell'input iniziale per ogni correzione. Al secondo fallimento pertinente sospendere il retry e richiedere una prova discriminante. Per alternative concorrenti scegliere Arena, per parti disgiunte Swarm. In pausa salvare esito dell'ultimo passo atomico, effetti incerti e prossima verifica. Evitare commit WIP automatici di modifiche locali.

**Collaudo PS-03** — Due patch fallite per la stessa ipotesi sospendono la terza. Un timeout del provider non incrementa questo contatore.

Riferimenti pstack · [principle-attack-the-premise](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-attack-the-premise/SKILL.md) · [arena](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/arena/SKILL.md) · [swarm](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/swarm/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
