# 01_layout — layout della sidebar

Obiettivo: riorganizzare lo spazio del pannello in `.claude/skills/caronte-panel/hooks/view.js` (`drawPanel`, `statsLines`) senza cambiare l'interfaccia verso `register.js`: `drawPanel(...)` continua a restituire `{ tree, page, pageCount }` e `agentCards` mantiene la forma delle schede.

## Decisioni (confermate dall'utente)

1. Logo adattivo: senza deleghe attive resta come oggi (20% in alto). Con almeno una delega attiva scende a 1-2 righe (wordmark compatto e link GitHub) e lo spazio va alle schede. Il footer dei totali non supera il 20%.
2. Scheda attiva compatta, circa 5 righe: stato, profilo e modello; task; attivita' corrente; barra di avanzamento; token in una riga. La riga di dettaglio dei test compare solo se `checks` e' `fail` o `stale`, in rosso.
3. Scheda conclusa in 2 righe: stato con data, profilo e task; token in sintesi. Le operazioni (`card.operations`) non si elencano piu': mostra al massimo un conteggio, per esempio `· 3 operazioni`. Nessuna nuova interazione e nessuna modifica a `register.js`.
4. Paginazione per scheda intera: nessuna scheda spezzata fra due pagine. Le attive restano fisse in cima fuori dalla paginazione; si pagina solo sulle concluse. Intestazione `SUBAGENT 2/9 attivi · pag 1/3` (versione corta se `width < 31`).
5. Terminali piccoli: sotto 24 colonne spariscono modello e cache e il token resta su una riga. Sotto 12 righe il pannello mostra solo intestazione e attive.

## Fuori perimetro

`register.js`, `history.js`, `wordmark.js`, `ferryman.js`, il formato dello storico e la vista ASCII (`drawArtwork`, `artworkWindow`).

## Verifica

`node --test tests/panel.test.cjs`. Aggiorna le asserzioni esistenti che dipendono dal vecchio layout solo se il cambio e' voluto da questa specifica. Aggiungi test per `drawPanel` a tre dimensioni (stretto, basso, normale) con 0, 2 e 10 schede, e verifica che nessuna scheda venga tagliata fra pagine.

## Esito

Da compilare nell'handoff.
