# 01_espansione — espansione dei dettagli di una scheda

Obiettivo: cliccando l'intestazione di una scheda agent nella sidebar, la scheda si espande e mostra i dettagli completi; un secondo click la comprime.

## Stato di partenza

Il layout compatto e' gia' in `view.js` (`cardLines`, `drawPanel`): scheda attiva di circa 5 righe, conclusa di 2, paginazione per scheda intera con attive fisse in cima. La scheda conclusa mostra solo il conteggio delle operazioni; questa fase sostituisce quella limitazione: le operazioni si vedono nella scheda espansa. Il verificatore del run precedente (`.icm/sidebar-layout`) non e' piu' valido dopo questa fase: e' atteso.

## Decisioni

1. Click: l'intestazione di ogni scheda (riga di stato) diventa un `Button` con `key` unica per scheda e `onPress` che alterna espanso/compresso. Il componente Button e' l'unico elemento cliccabile del pannello (vedi `Button({ key: 'open-art', ... })`).
2. Stato: un `Set` di chiavi scheda in `board.expanded` dentro `register.js`, azzerato dove si azzerano `page` e `cards` al cambio sessione (circa riga 227). Il toggle invalida `ui.render` come `selectPage`. Chiave scheda: usa un identificatore stabile e unico anche per le schede dallo storico (verifica come `register.js` le costruisce, circa riga 152, e `history.js`: `card.session` piu' `card.id` se serve).
3. `drawPanel` riceve due argomenti nuovi, opzionali e retrocompatibili: `expanded` (Set, default vuoto) e `toggleCard(key)`. Il valore di ritorno resta `{ tree, page, pageCount }`.
4. Contenuto espanso, sotto l'intestazione: task completo con a capo (se `Text` non supporta il wrap, spezzalo a mano alla larghezza; niente troncamento a una riga); modello; data di inizio per le attive o di registrazione per le concluse; tutte le operazioni (`card.operations`) una per riga con `› `; token in quattro righe distinte (Input, Output, Cache read, Cache write); per le attive anche l'attivita' corrente e la barra come oggi; riga di dettaglio dei test sempre visibile se `progress` esiste (testo di `checkLabels` o 'Test passati · diff rivisto' / 'Diff rivisto' / 'In attesa di revisione del diff').
5. Indicatore: `▸` sull'intestazione compressa e `▾` sull'espansa, prima dello stato. Il testo di stato deve restare riconoscibile dai test esistenti (`Concluso`, `Attivo`).
6. Layout: le schede espanse sono piu' alte. La paginazione resta per scheda intera, ma `perPage` non puo' piu' assumere 3 righe per scheda: accumula le altezze reali dei blocchi e riempi la pagina finche' stanno nello spazio. Una scheda espansa piu' alta dello spazio disponibile resta visibile da sola in una pagina, troncata in fondo: non deve produrre pagine vuote ne' cicli.
7. Le attive restano fisse in cima come ora. Una attiva espansa che non entra viene troncata come oggi (limite gia' noto).
8. Terminali stretti (`< 24` colonne) e bassi (`< 12` righe): l'intestazione resta cliccabile; sotto 12 righe il comportamento di oggi non cambia (niente concluse).

## Fuori perimetro

`history.js`, `wordmark.js`, `ferryman.js`, la vista ASCII, i comandi `/caronte-panel`, il formato dello storico, GUIDA.md.

## Verifica

`node --test tests/panel.test.cjs`. Aggiungi test per: intestazione come Button con `key`; `onPress` che aggiunge/rimuove la chiave in `expanded` tramite `toggleCard`; scheda espansa con operazioni, quattro righe di token e task completo; paginazione con schede espanse (nessuna scheda spezzata, tutte raggiungibili); nessun cambiamento visibile per schede compresse rispetto a oggi, salvo l'indicatore `▸`; azzeramento di `board.expanded` al cambio sessione. Aggiorna le asserzioni esistenti solo dove l'indicatore le rompe.

## Esito

Da compilare nell'handoff.
