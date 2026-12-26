# 05_approvazione — approvazione esplicita dei tetti di spesa

ROUTING: meccanica · nessun profilo: è un passo umano. Il campo `human` del manifest è la stringa con la domanda completa, mostrata all'utente così com'è; `approval.question` del protocollo deve coincidere con essa (lo controllano i verify di 01 e 05).

## Obiettivo
Registrare la risposta esplicita dell'utente in chat ai tetti di spesa, prima di qualsiasi sessione a pagamento. Il pilota, la calibrazione e la misura partono solo dopo questa fase.

## Input
- protocol.json di 01 (`approval.question`, `budget`)
- handoff di 04 (stato del runner)

## Procedura
1. Il coordinatore (o l'autopilota) pone in chat all'utente la domanda del campo `human`, testo invariato:
   > Approvi l'esecuzione del benchmark bench-kit-001 (bracci A, B e C su 8 lavori TypeScript, sessioni eseguite da Claude con il tuo abbonamento; i dollari sono l'equivalente calcolato da Claude Code)? Costo stimato: 40-119 USD. Tetti proposti: 10 USD per il pilota e 80 USD in tutto, pilota compreso; la misura si ferma al raggiungimento del tetto e i tagli seguono l'ordine del protocollo. Puoi approvare tetti più bassi, non più alti. Rispondi «sì» per i tetti proposti, «sì» con i tuoi tetti (pilota e totale in USD), oppure «no».
2. Solo dopo una risposta esplicita il coordinatore scrive `budget.json`. Nessun agent lo produce da solo e il silenzio non vale come approvazione.
3. Regola di registrazione: `recordedBy` è `coordinatore`; `budget.json` si scrive solo dopo la risposta esplicita in chat; i tetti registrati sono uguali o inferiori ai proposti (l'utente può approvare tetti più bassi, mai più alti). Se nega l'approvazione, la catena si ferma qui.

## Output
`.icm/bench-kit/05_approvazione/output/bench-kit-001/budget.json`:
```json
{
  "recordedBy": "coordinatore",
  "approved": true,
  "question": "<identica al campo human e a protocol.approval.question>",
  "answerText": "<testo della risposta dell'utente, letterale>",
  "approvedAt": "<ISO 8601 della risposta>",
  "proposedUsd": {"pilot": 10, "total": 80},
  "capsUsd": {"pilot": "<0 < x <= 10>", "total": "<pilot <= y <= 80>"},
  "protocolSha256": "<sha256 di protocol.json>"
}
```

## Verify
Controlla i campi sopra, i limiti dei tetti e che l'hash corrisponda al protocol.json corrente (protocollo congelato).

## Punto da controllare
L'hook di fine turno confronta lo stato Git con la baseline e potrebbe segnalare la scrittura di budget.json da parte del coordinatore. Si tratta di un output di stato sotto `.icm`. Se l'hook la blocca, la scrittura passa da una delega meccanica con il testo letterale della risposta nel brief.

## Qualità
Nessun codice: tool di qualità non applicabili.

## Arresto
Verify verde, oppure catena ferma se l'approvazione è negata.
