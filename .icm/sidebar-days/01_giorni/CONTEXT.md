# 01_giorni — raggruppamento delle schede per giorno

Obiettivo: nella sidebar le schede subagent sono divise per giorno di esecuzione, ciascun gruppo con una riga di intestazione.

## Stato di partenza

`view.js`: `drawPanel` mette le attive fisse in cima (`fixed`, con `block(card)` = righe + separatore) e impagina le concluse per scheda intera con le altezze reali (`fill`, `doneBlocks`, `pages`). Le schede hanno `start` (ms, avvio) e, se concluse, `recordedAt`. Quelle dello storico hanno `start` salvato. Non esiste alcuna nozione di giorno.

## Decisioni

1. Giorno di una scheda: data **locale** di `card.start`; se `start` manca o non e' un numero finito > 0, usa `recordedAt` con la stessa regola; se mancano entrambi la scheda non ha giorno e non genera intestazione (resta nel gruppo precedente).
2. Etichetta (esporta `dayLabel(timestamp, now = Date.now())`, pura): `Oggi`, `Ieri`, altrimenti `Intl.DateTimeFormat('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })` (per esempio `lun 01/12/2026`). Il confronto oggi/ieri avviene sul giorno locale, non su 24 ore.
3. Intestazione di gruppo: una riga `Etichetta · N` con N = numero di schede di quel giorno nel pannello (totale del giorno, non della pagina), `line(testo, aqua, true)`. Non e' cliccabile.
4. Ordine: i giorni dal piu' recente al piu' vecchio; dentro un giorno le attive prima (come oggi), poi per `start` decrescente. Ordina in `drawPanel`, senza modificare `agentCards` ne' `register.js`.
5. Attive: restano fisse in cima fuori dalla paginazione, ciascun giorno delle attive con la sua intestazione (di norma `Oggi`). Le intestazioni contano nel budget di righe (`budget`); se non ci stanno, si perdono prima le schede attive piu' vecchie come oggi, mai si lascia un'intestazione orfana senza scheda sotto.
6. Concluse paginate: le pagine restano composte da schede intere. Se una pagina inizia con schede di un giorno la cui intestazione e' su una pagina precedente, l'intestazione del giorno si ripete in cima alla pagina. L'altezza dell'intestazione si somma a quella dei blocchi nel calcolo di `fill`; una pagina non finisce mai con un'intestazione senza scheda. Una scheda piu' alta dello spazio resta sola come oggi (con la sua intestazione se ci sta).
7. Se tutte le schede cadono nello stesso giorno l'intestazione compare comunque (una riga in piu'): e' voluto, coerente con la richiesta di dividere per giorno.
8. Sotto 12 righe di altezza (`bodyRows < 12`) e sotto 24 colonne il comportamento attuale non cambia: niente intestazioni nei casi in cui oggi non compaiono concluse; per le attive sotto 12 righe nessuna intestazione. Larghezza stretta: intestazione troncata a destra come le altre righe.
9. `drawPanel` accetta un argomento opzionale `now` (default `Date.now()`) usato solo per `Oggi/Ieri`, per rendere i test deterministici. Nessun altro cambio di interfaccia: ritorno invariato `{ tree, page, pageCount }`.
10. Il contatore `SUBAGENT n/m` e la paginazione `pag a/b` restano invariati. Le schede compresse, espanse e il costo non cambiano.

## Fuori perimetro

`register.js`, `history.js`, `wordmark.js`, il footer dei totali, la vista ASCII, GUIDA.md, `agentCards`.

## Verifica

`node --test tests/panel.test.cjs`. Test da aggiungere con `now` fisso e timestamp costruiti con `new Date(anno, mese, giorno, ora)` (locale): `dayLabel` per oggi, ieri e una data piu' vecchia (formato italiano); tre giorni di schede danno tre intestazioni nell'ordine corretto con il conteggio giusto; le attive sono in cima sotto la loro intestazione; con molte concluse su piu' pagine l'intestazione si ripete in cima alla pagina che continua il giorno e nessuna pagina termina con un'intestazione; tutte le schede restano raggiungibili; schede senza `start` e `recordedAt` non producono intestazione; sotto 12 righe nessuna intestazione. Aggiorna le asserzioni esistenti che contano righe o posizioni e che le intestazioni spostano (le schede dei test hanno `start` piccoli, quindi cadono nel 1970 e producono un'intestazione): modifica solo quelle, spiegando nell'handoff cosa e' cambiato.

## Esito

Da compilare nell'handoff. Priorita': scrivi l'handoff appena i test passano; hai pochi turni, quindi parti subito dal codice e non esplorare altro.
