# 01_fix — costo visibile nella vista compatta

## Problema osservato

L'utente vede `$ —` al posto dell'importo. Causa verificata dall'orchestratore sui dati reali (`.git/caronte-sidebar/card-*.json`): le schede concluse salvate prima della funzione costo non hanno il campo `cost`, e anche una salvata subito dopo non lo ha. Hanno pero' `model` (id pulito, per esempio `sonnet-5-5`, `haiku-5-5`) e `usage` ([input, output, cache read, cache write]), quindi il costo si puo' ricalcolare quando si disegna la scheda. Inoltre l'utente vuole il costo nella "preview", cioe' nella **vista compatta** della scheda (non nell'espansa).

## Decisioni

1. In `view.js` aggiungi `cardCost(card)`: se `Number.isFinite(card.cost)` ritorna `card.cost`, altrimenti `agentCost(card.model, card.usage)` (gestisce gia' l'id pulito, l'alias e `usage` assente = `null`). Usala ovunque oggi si legge `card.cost`: riga dei token compressa (attiva e conclusa) e riga `Costo stim.` dell'espansa. `agentCost`, `modelPrice` e `agentCards` non cambiano. `register.js` e `history.js` non si toccano.
2. Vista compatta: il costo va **all'inizio** della riga dei token, cosi' il troncamento a destra (`truncate-end`) non lo nasconde mai. Formato: `$0,0123 · In 46   Out 12.408`. Scheda attiva a larghezza normale: `$0,0123 · In 46   Out 12.408   Cache ↓ 993.030   ↑ 58.435`; sotto 24 colonne senza cache. Scheda conclusa: `$0,0123 · In 46   Out 12.408 · profilo · task`.
3. Con `usage` assente la riga resta `Token —` (invariata). Con `usage` presente ma costo non calcolabile (modello assente o sconosciuto) il costo resta `$ —` in prima posizione.
4. Altezze invariate: nessuna riga in piu' ne' in meno per le schede compresse, quindi paginazione e layout non cambiano.
5. Formato importo invariato (`Intl it-IT`, 2-4 decimali, `$` davanti).

## Fuori perimetro

`register.js`, `history.js`, `wordmark.js`, footer dei totali, vista ASCII, GUIDA.md, listino.

## Verifica

`node --test tests/panel.test.cjs`. Aggiorna le asserzioni esistenti che dipendono dal vecchio ordine (`In … Out … · $…`) e aggiungi: una scheda **senza** campo `cost` ma con `model: 'sonnet-5-5'` e `usage` mostra l'importo calcolato nella riga compatta (valore calcolato a mano); lo stesso con `cost: null` esplicito; modello sconosciuto = `$ —` in prima posizione; il costo resta visibile a 22 colonne e con task molto lungo (il testo troncato a destra non lo perde); nell'espansa `Costo stim.` mostra l'importo ricalcolato; altezza compressa invariata; il test 'project history' continua a passare con il ripristino dallo storico.

## Esito

Da compilare nell'handoff. Priorita': scrivi l'handoff appena i test passano; hai pochi turni.
