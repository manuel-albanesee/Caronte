# 01_grigio — intestazione conclusa in grigio chiaro

Richiesta dell'utente: "deve essere grigio chiaro il testo che adesso è verde nella sidebar". L'errore da correggere e' dell'orchestratore: nella fase precedente la riga 1 della scheda conclusa e' tornata al colore di stato, che per `completed` e' `good` (#A8EAA2, verde). L'utente non ha mai chiesto il verde.

## Stato di partenza

In `view.js`: `cardLines` conclusa compatta = `[head('▸ ' + status + (who ? ' ' + who : ''), color), rich(tokenRow(card, true))]`; espansa = `head('▾ ' + status + (active ? ' · ' : ' ') + card.profile, color)`, dove `color` e' il colore di stato (`good` per completed, `red` per failed/killed, aqua per running…).

## Decisioni

1. Per le schede con stato `completed`, il testo dell'intestazione compatta (`▸ ✓ profilo · task`) e dell'intestazione espansa (`▾ ✓ profilo`) e' **grigio chiaro**: usa il `muted` esistente (#9EB5C2), senza nuove costanti. Il simbolo ✓ ha lo stesso colore del resto della riga.
2. `failed` e `killed` mantengono il colore di stato (rosso `red`): sono errori e restano segnalati. Le schede attive (`pending`, `running`, `waiting`, `idle`) non cambiano.
3. Resta tutto il resto: costo arancione solo sull'importo, In/Out slate #7F929C, cache muted, layout, altezze, giorni, paginazione. Non cambiare altro testo verde (riga dettaglio test `Test passati · diff rivisto`): fuori perimetro. La barra di avanzamento cambia invece secondo le decisioni 4 e 5.
4. **Barra di avanzamento obbligatoria durante l'esecuzione** (richiesta aggiuntiva dell'utente: "obbligatorio per la sidebar durante l'esecuzione di un subagent mostrare la barra di avanzamento dei lavori"). Ogni scheda con `isActive(card.status)` (`pending`, `running`, `waiting`) mostra sempre la riga della barra, compressa ed espansa, a ogni larghezza (anche sotto 24 colonne) e a ogni altezza in cui la scheda attiva compare: la riga non viene mai omessa. Con `card.progress` presente: barra e testo come oggi (`━━━━──────── 66% · 2/3`). Senza `card.progress`: barra vuota `──────────` seguita da ` —`, al posto di `Avanzamento —` (nessuna percentuale inventata). L'altezza della scheda attiva compatta non cambia (la riga esisteva gia'). Le schede non attive non mostrano la barra.
5. **La barra e' arancione (`orange`, #FF9F40) finche' e' visibile**, in ogni stato: con e senza `progress`, anche al 100% (oggi diventa `good` verde: va tolto). E' una deroga esplicita richiesta dall'utente alla regola precedente "arancione solo sull'importo del costo": l'arancione compare ora sull'importo del costo e sulla barra di avanzamento delle schede attive, non altrove. La riga di dettaglio test sotto la barra mantiene i suoi colori.

## Fuori perimetro

`register.js`, `history.js`, `wordmark.js`, footer, vista ASCII, GUIDA.md, altri testi verdi.

## Verifica

Solo `node --test tests/panel.test.cjs`. Mai la suite completa. Aggiorna le asserzioni che oggi si aspettano `#A8EAA2` sull'intestazione conclusa/espansa (`completed`) e aggiungi: header conclusa e espansa `completed` = `#9EB5C2`; header di una scheda `failed` resta rosso; header attiva invariata. Barra: scheda attiva senza `progress` mostra la barra vuota e ` —` in arancione (non piu' `Avanzamento —`); con `progress` a 66% e a 100% la barra e' arancione (mai verde); presente a 22 colonne e con l'espansa; assente nelle schede concluse; altezza compatta attiva invariata. Aggiorna le asserzioni esistenti su `Avanzamento —` e sul colore `good` della barra.

## Esito

Da compilare nell'handoff. Fai prima il codice, poi i test, poi l'handoff; hai pochi turni.
