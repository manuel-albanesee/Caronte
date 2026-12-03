# 01_arancione — solo il valore del costo in arancione

Richiesta dell'utente: "metti solo valore del costo del subagent in arancione". Oggi `view.js` usa `orange` (#FF9F40) in piu' punti: va lasciato **solo sull'importo** del costo.

## Stato di partenza

- Riga 1 della scheda conclusa (`head('▸ ' + status + ' ' + who, orange)`): arancione. Va riportata al colore di stato che aveva prima della fase di stile, cioe' il `color` restituito da `statuses.get(card.status)` (verde `good` per `completed`, rosso per `failed`/`killed`).
- Intestazione espansa: `head('▾ …', active ? color : orange)`: stessa correzione, sempre `color` di stato.
- Riga dei token (`tokenRow`): importo `$…` arancione (resta), `In x   Out y` slate #7F929C (resta), cache muted (resta).
- Espansa, riga `Costo stim.`: oggi tutta in `orange` con `line(...)`.

## Decisioni

1. L'arancione compare solo sull'importo: il testo `$0,0123` (o `$ —` quando il costo non e' calcolabile) nelle righe compatte e l'importo della riga espansa. Nessun'altra parte della scheda e' arancione.
2. Riga espansa: l'etichetta `Costo stim.` (con i suoi spazi) in `ink`, l'importo in `orange`, come due segmenti sulla stessa riga: usa lo stesso meccanismo a segmenti di `tokenRow`/`rich` (un `Text` con figli `Text` colorati). Se manca il costo l'importo e' `—` e anche questo segmento resta arancione.
3. Riga 1 della conclusa e intestazione espansa tornano al colore di stato (`color`); il simbolo senza parola (`✓`, `×`, `■`) e il resto del testo (`profilo · task`) non cambiano.
4. Costante `orange` invariata; non toccare `slate`, `warm` (footer) e le altezze. Layout, paginazione, giorni, costo ricalcolato, espansione e refresh live non cambiano.

## Fuori perimetro

`register.js`, `history.js`, `wordmark.js`, footer, vista ASCII, GUIDA.md.

## Verifica

`node --test tests/panel.test.cjs` (17 test oggi). Aggiorna le asserzioni sui colori della fase precedente (riga 1 e intestazione espansa non piu' `orange`) e aggiungi: nella riga compatta solo il segmento con l'importo `$…` ha `color` arancione, nessun altro nodo della scheda e' arancione (cerca ricorsivamente l'arancione nell'albero di una scheda conclusa, attiva ed espansa e verifica che ricorra solo sull'importo); riga 1 conclusa ha il colore `good`; riga espansa `Costo stim.` ha l'etichetta `ink` e l'importo arancione.

## Esito

Da compilare nell'handoff. Fai prima il codice, poi i test, poi l'handoff; hai pochi turni.
