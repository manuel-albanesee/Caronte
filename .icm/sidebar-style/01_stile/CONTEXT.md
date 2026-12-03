# 01_stile — stile della scheda compatta

Richiesta dell'utente e risposte alle sue scelte, da rispettare alla lettera.

## Stato di partenza

`view.js`: `cardLines` produce la scheda compatta. Conclusa: riga 1 = `head('▸ ' + status + when + operations, color)` (Button con `label`), riga 2 = `tokenRow(card, true)` + ` · profilo · task`. Attiva: riga 1 = head con status, profilo e modello; poi task, attivita', barra, `tokenRow`. `tokenRow` produce `$costo · In x   Out y [   Cache ↓ r   ↑ w]` (costo in testa, ricalcolato da `cardCost`). `head(card, value, color)` in `drawPanel` crea il `Button({ key, label, onPress })` e ignora il colore. Colori: `aqua`, `ink`, `muted`, `dim`, `warm` ecc. in cima al file.

## Decisioni

1. **Scheda conclusa, riga 1 (cliccabile)**: `▸ ✓ profilo · task` (indicatore `▾` se espansa). Solo il simbolo ✓: togli la parola `Concluso` (e `Attivo`/altre parole di stato restano invariate per le non concluse: il testo `✓ Concluso` esiste solo per `completed`; per gli altri stati finali `failed` e `killed` mantieni il simbolo e togli anche la parola, cioe' `× ` e `■ `, coerente). Data/ora e conteggio operazioni non stanno piu' nella riga compatta: restano nell'espansa (`Registrata …` e l'elenco `›`). L'intera riga 1 e' **arancione** (grassetto come oggi).
2. **Scheda conclusa, riga 2**: `$costo · In x   Out y` e nient'altro (niente profilo e task, ora in riga 1). Il costo in testa e' **arancione**. Il conteggio token `In x   Out y` e' **grigio leggermente scuro `#7F929C`** (nuova costante, per esempio `slate`; piu' scuro di `muted` `#9EB5C2`, piu' chiaro di `dim` `#54717C`). Il separatore ` · ` in `dim` o `slate`. Se `usage` manca resta `Token —`.
3. **Il colore sulla riga 1 si ottiene con i figli del Button**, come nell'esempio ufficiale dei mod (`<Button><Text …/></Button>`): `Button({ key, onPress, children: [Text({ color, weight: 'bold', wrap: 'truncate-end', children: [testo] })] })`. Abbandona `label` per le intestazioni. Aggiorna lo stub `button` dei test in `tests/panel.test.cjs` perche' renda anche `children` (`children: props.children ?? [props.label]`) e correggi i test che leggono `.label` con `lines(nodo)` o un helper equivalente. Il colore reale non e' verificabile fuori dal terminale: verifica nei test che il nodo `Text` dentro il Button porti `color` arancione.
4. **Arancione**: nuova costante `orange` (suggerito `#FF9F40`, un arancione pieno distinto da `warm` `#FFCA80`). Usalo per: riga 1 della conclusa, importo del costo nelle righe token (compressa conclusa e attiva) e riga `Costo stim.` dell'espansa. Il footer dei totali non cambia.
5. **Scheda attiva**: struttura e righe invariate (status/profilo/modello, task, attivita', barra, token). Cambiano solo i colori: importo arancione e `In x   Out y` in `#7F929C`; la parte cache (`Cache ↓ r   ↑ w`) resta `muted`. L'intestazione attiva resta con il colore di stato come oggi, ma passa anch'essa ai figli del Button.
6. **Espansa**: i token `Input`/`Output` in `#7F929C`, cache come oggi, `Costo stim.` arancione. Il simbolo `✓` senza `Concluso` anche nell'intestazione espansa.
7. **Visibilita' del costo durante ogni esecuzione**: per ogni scheda attiva con `usage`, il costo e i token devono essere visibili e aggiornarsi durante l'esecuzione, non solo a fine lavoro. Verifica in `register.js` (`updateBoard`, `refresh`, gli handler `tool.run`, `turn.complete`, il tick del clock) che il pannello si ridisegni mentre l'agent e' in `running` e che `agentCards` rilegga `agent.usage` a ogni refresh; se un percorso lo impedisce (per esempio un refresh saltato quando il pannello e' aperto ma nessun evento di fine turno), correggilo con la modifica minima in `register.js`. Una scheda attiva senza ancora `usage` mostra `Token —` (nessun costo inventato) e passa al costo appena arriva. Vale per ogni agent e per le riprese dello stesso agent (l'uso si somma con `combineUsage`).
8. Altezze: la conclusa compatta resta di 2 righe (header + token), l'attiva invariata; paginazione, intestazioni dei giorni, espansione e costo ricalcolato non cambiano comportamento.

## Fuori perimetro

`history.js`, `wordmark.js`, `ferryman.js`, il footer dei totali, la vista ASCII, GUIDA.md, il listino prezzi, la logica dei giorni.

## Verifica

`node --test tests/panel.test.cjs` (15 test oggi). Aggiorna le asserzioni che dipendono da `Concluso`, dalla data e dal conteggio operazioni nella riga compatta, dall'ordine `profilo · task` in riga 2 e da `.label`, spiegando nell'handoff ogni modifica. Aggiungi test: riga 1 conclusa = `▸ ✓ profilo · task` senza `Concluso`; riga 2 = `$costo · In x   Out y` con il solo costo e i token; colore `orange` sul Text dentro il Button di riga 1 e sul costo, `#7F929C` su In/Out; scheda attiva con `usage` mostra il costo e, ridisegnata con `usage` maggiore, il nuovo importo; scheda attiva senza `usage` mostra `Token —`; test sul percorso live di `register.js` (usa il test 'the live panel toggles…' come modello) che dimostri l'aggiornamento del costo mentre l'agent e' `running`.

## Esito

Da compilare nell'handoff. Priorita' di lavoro, in ordine: 1) leggi contratto, `cardLines`/`tokenRow`/`head`/`drawPanel` in view.js e i test; 2) scrivi il codice; 3) aggiorna i test e lancia; 4) scrivi l'handoff PRIMA di ogni rifinitura: hai pochi turni.
